-- Run after all migrations in a disposable database.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000031'),
 ('00000000-0000-4000-8000-000000000032');
set local role authenticated;
do $$
declare
  owner_id uuid := '00000000-0000-4000-8000-000000000031';
  space_id uuid := gen_random_uuid();
  member_id uuid;
  history bigint[];
  batch jsonb;
  snapshot jsonb;
  stats jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.organify_workspace_create(space_id,owner_id,'{}','{}');
  select membership_id into member_id from public.organify_workspace_list();
  select jsonb_agg(jsonb_build_object('opId',gen_random_uuid(),'deviceId','a','ciphertext','123456'))
    into batch from generate_series(1,3);
  snapshot := jsonb_build_array(jsonb_build_object('opId',gen_random_uuid(),'deviceId','b','ciphertext','merged'));
  perform public.organify_push(batch,owner_id);
  select array_agg("cursor"::bigint order by "cursor"::bigint) into history from public.organify_pull('0',100,owner_id);
  -- A later upload is not part of this plan.
  perform public.organify_push(snapshot,owner_id);
  begin
    perform public.organify_compact(owner_id,null,null,history,history[1:2],snapshot);
    raise exception 'duplicate snapshot accepted';
  exception when unique_violation then null; end;
  begin
    perform public.organify_compact(owner_id,null,null,history,array[history[1],-1], '[]');
    raise exception 'partially valid discard accepted';
  exception when invalid_parameter_value then null; end;
  assert (select count(*)=4 from public.organify_pull('0',100,owner_id));
  assert public.organify_compact(owner_id,null,null,history,history[1:2],'[]')=12;
  perform public.organify_push(batch,owner_id);
  assert (select count(*)=2 from public.organify_pull('0',100,owner_id));
  assert (select count(*)=1 from public.organify_pull(history[3]::text,100,owner_id));
  begin
    perform public.organify_compact(owner_id,null,null,history,history[3:3],'[]');
    raise exception 'stale plan accepted';
  exception when sqlstate 'PT409' then null; end;

  perform public.organify_workspace_push(space_id,member_id,batch);
  select array_agg("cursor"::bigint order by "cursor"::bigint) into history
    from public.organify_workspace_pull(space_id,member_id,'0',100);
  assert public.organify_compact(owner_id,space_id,member_id,history,history[2:3],snapshot)=6;
  perform public.organify_workspace_push(space_id,member_id,batch);
  assert (select ciphertext='merged' from public.organify_workspace_pull(space_id,member_id,history[3]::text,100));
  stats := public.organify_cloud_usage(owner_id);
  assert stats->>'compaction'='true';
  assert stats->'personal'='{"bytes":12,"operations":2}'::jsonb;
  assert stats->'spaces'->0 @> '{"bytes":12,"operations":2}'::jsonb;
  assert not has_function_privilege('anon','public.organify_compact(uuid,uuid,uuid,bigint[],bigint[],jsonb)','execute');
end;
$$;
reset role;
insert into public.organify_workspace_members (workspace_id,user_id,key_box)
select id,'00000000-0000-4000-8000-000000000032','{}' from public.organify_workspaces
where owner_id='00000000-0000-4000-8000-000000000031';
set local role authenticated;
do $$
declare
  guest uuid := '00000000-0000-4000-8000-000000000032';
  w record;
begin
  perform set_config('request.jwt.claim.sub',guest::text,true);
  select * into strict w from public.organify_workspace_list();
  begin
    perform public.organify_compact(guest,w.id,w.membership_id,'{1,2}','{1}','[]');
    raise exception 'guest compacted shared history';
  exception when insufficient_privilege then null; end;
  begin
    perform public.organify_compact('00000000-0000-4000-8000-000000000031',null,null,'{1,2}','{1}','[]');
    raise exception 'guest impersonated owner';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
