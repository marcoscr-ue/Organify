-- Disposable project only. Run after all cloud migrations.
begin;
-- Check the defaults without depending on the project's existing amounts.
update public.organify_cloud_settings set project_mb = default, project_hard = default
where singleton is true;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'), ('00000000-0000-4000-8000-000000000003');
insert into public.organify_cloud_admins values ('00000000-0000-4000-8000-000000000001');
insert into public.organify_workspaces values ('10000000-0000-4000-8000-000000000001',
 '00000000-0000-4000-8000-000000000002','{}');
insert into public.organify_workspace_members (workspace_id,user_id,key_box)
select '10000000-0000-4000-8000-000000000001',id,'{}' from auth.users
where id in ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003');
set local role authenticated;
do $$
declare
  admin_id uuid := '00000000-0000-4000-8000-000000000001';
  owner_id uuid := '00000000-0000-4000-8000-000000000002';
  guest_id uuid := '00000000-0000-4000-8000-000000000003';
  space_id uuid := '10000000-0000-4000-8000-000000000001';
  membership uuid;
  big jsonb := jsonb_build_array(jsonb_build_object('opId', gen_random_uuid(), 'deviceId','a','ciphertext',repeat('x',1000000)));
  small jsonb := jsonb_build_array(jsonb_build_object('opId', gen_random_uuid(), 'deviceId','b','ciphertext','a'));
  directory jsonb;
begin
  assert not has_function_privilege('authenticated','public.organify_cloud_check_batch(uuid,uuid,jsonb)','execute');
  assert not has_function_privilege('anon','public.organify_cloud_directory(uuid)','execute');
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  -- API sessions may require WHERE on every UPDATE, including nested RPCs.
  assert pg_get_functiondef('public.organify_cloud_configure(uuid,integer,integer,text)'::regprocedure)
    ~* 'update public\.organify_cloud_settings[^;]+where s\.singleton is true';
  assert pg_get_functiondef('public.organify_cloud_defaults(uuid,integer,boolean,integer,boolean,text)'::regprocedure)
    ~* 'update public\.organify_cloud_settings[^;]+where s\.singleton is true';
  assert public.organify_cloud_usage(admin_id) @> '{"projectMB":500,"projectHard":true}'::jsonb;
  perform public.organify_cloud_defaults(admin_id, null, false, 50, true, 'eu-west-3');
  assert public.organify_cloud_usage(admin_id) @> '{"projectMB":500,"projectHard":true,"defaultMB":50,"defaultHard":true,"region":"eu-west-3"}'::jsonb;
  perform public.organify_cloud_defaults(admin_id, 750, false, 50, false, 'eu-west-3');
  perform public.organify_cloud_configure(admin_id, null, 50, 'eu-west-3');
  assert public.organify_cloud_usage(admin_id) @> '{"projectMB":750,"projectHard":true,"defaultMB":50,"defaultHard":false}'::jsonb;
  perform public.organify_cloud_defaults(admin_id, null,false,1,true,null);
  directory := public.organify_cloud_directory(admin_id);
  assert directory @> jsonb_build_array(jsonb_build_object('id',space_id,'kind','workspace','owner',owner_id));
  assert directory @> jsonb_build_array(jsonb_build_object('id',owner_id,'kind','account','inherited',true,'hard',true,'mb',1));
  assert not exists(select 1 from public.organify_workspace_list());
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    perform public.organify_cloud_defaults(owner_id, null, false, 50, true, 'eu-west-3');
    raise exception 'non-admin updated defaults';
  exception when insufficient_privilege then null; end;
  assert public.organify_cloud_usage(owner_id)->>'accountMB' = '1';
  assert jsonb_array_length(public.organify_cloud_directory(owner_id)) = 2;
  begin
    perform public.organify_cloud_directory(admin_id);
    raise exception 'directory mismatch allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.organify_cloud_set_quota(owner_id,'account',owner_id,2,false,false);
    raise exception 'self-assignment allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.organify_cloud_set_quota(owner_id,'workspace',space_id,2,true,false);
    raise exception 'owner exceeded account amount';
  exception when invalid_parameter_value then null; end;
  perform public.organify_cloud_set_quota(owner_id,'workspace',space_id,1,false,false);
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  select membership_id into membership from public.organify_workspace_list() where id = space_id;
  assert jsonb_array_length(public.organify_cloud_directory(guest_id)) = 1;
  begin
    perform public.organify_cloud_set_quota(guest_id,'workspace',space_id,1,true,false);
    raise exception 'guest edited quota';
  exception when insufficient_privilege then null; end;
  perform public.organify_workspace_push(space_id,membership,big || big);
  perform public.organify_workspace_push(space_id,membership,big);
  begin
    perform public.organify_workspace_push(space_id,membership,big || small);
    raise exception 'owner budget bypassed';
  exception when sqlstate 'PT413' then assert sqlerrm = 'organify_quota_account'; end;
  assert (select count(*) from public.organify_workspace_pull(space_id,membership,'0',100)) = 1;
  perform public.organify_push(small,guest_id);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.organify_cloud_set_quota(admin_id,'account',owner_id,1,false,false);
  directory := public.organify_cloud_directory(admin_id);
  assert directory @> jsonb_build_array(jsonb_build_object('id',owner_id,'kind','account','bytes',1000000,'hard',false));
  perform set_config('request.jwt.claim.sub',guest_id::text,true);
  perform public.organify_workspace_push(space_id,membership,small);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.organify_cloud_set_quota(admin_id,'workspace',space_id,1,true,false);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    perform public.organify_cloud_set_quota(owner_id,'workspace',space_id,null,false,true);
    raise exception 'admin cap removed by owner';
  exception when insufficient_privilege then null; end;
  select membership_id into membership from public.organify_workspace_list() where id = space_id;
  perform public.organify_workspace_push(space_id,membership,small);
  begin
    perform public.organify_workspace_push(space_id,membership,jsonb_set(small,'{0,opId}',to_jsonb(gen_random_uuid())));
    raise exception 'space budget bypassed';
  exception when sqlstate 'PT413' then assert sqlerrm = 'organify_quota_space'; end;
  perform public.organify_cloud_set_quota(owner_id,'personal',owner_id,1,true,false);
  perform public.organify_push(big,owner_id);
  begin
    perform public.organify_push(small,owner_id);
    raise exception 'personal budget bypassed';
  exception when sqlstate 'PT413' then assert sqlerrm = 'organify_quota_space'; end;
  perform public.organify_cloud_set_quota(owner_id,'personal',owner_id,null,false,true);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.organify_cloud_set_quota(admin_id,'account',owner_id,null,false,false);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.organify_cloud_usage(owner_id)->>'accountMB' is null;
  perform public.organify_push(small,owner_id);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.organify_cloud_set_quota(admin_id,'account',owner_id,null,false,true);
  perform public.organify_cloud_defaults(admin_id,1,true,1,true,null);
  begin
    perform public.organify_push(small,admin_id);
    raise exception 'global budget bypassed';
  exception when sqlstate 'PT413' then assert sqlerrm = 'organify_quota_project'; end;
  perform public.organify_cloud_defaults(admin_id,1,false,1,true,null);
  begin
    perform public.organify_push(small,admin_id);
    raise exception 'old client disabled global quota';
  exception when sqlstate 'PT413' then assert sqlerrm = 'organify_quota_project'; end;
  perform public.organify_cloud_defaults(admin_id,500,true,1,true,null);
  perform public.organify_push(small,admin_id);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  assert public.organify_cloud_usage(owner_id)->>'accountMB' = '1';
  assert (select count(*) from public.organify_pull('0',100,owner_id)) = 2;
end;
$$;
rollback;
