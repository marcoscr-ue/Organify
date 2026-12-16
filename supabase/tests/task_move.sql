begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000091');
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000092');
insert into public.organify_workspaces values
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092','{}');
insert into public.organify_workspace_members(workspace_id,user_id,key_box)
 select '10000000-0000-4000-8000-000000000092', id, '{}' from auth.users
 where id in ('00000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000092');
set local role authenticated;
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000091';
  w uuid := gen_random_uuid();
  m uuid;
  src jsonb;
  dst jsonb;
  uploaded jsonb;
  other_space uuid := '10000000-0000-4000-8000-000000000092';
  guest uuid;
  first_page bigint;
begin
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.headers','{"x-organify-version":"0.23.0"}',true);
  perform public.organify_workspace_create(w,a,'{}','{}');
  select membership_id into m from public.organify_workspace_list() where id=w;
  perform public.organify_device_sync(a,null,null,'one','pc',0,'0',true);
  perform public.organify_device_sync(a,w,m,'two','pc',0,'0',true);
  perform public.organify_device_panel(a,w,m,null,true);
  src := jsonb_build_object('device','one','generation',0,'cursor','0','batch',
    jsonb_build_array(jsonb_build_object('deviceId','one','opId',gen_random_uuid(),'ciphertext','delete')));
  dst := jsonb_build_object('space',w,'membership',m,'device','two','generation',0,'cursor','0','batch',
    jsonb_build_array(jsonb_build_object('deviceId','two','opId',gen_random_uuid(),'ciphertext','copy')));
  assert not has_function_privilege('anon','public.organify_move_task(uuid,jsonb,jsonb)','execute');
  begin
    perform public.organify_move_task(a,src,dst||jsonb_build_object('membership',gen_random_uuid()));
    raise exception 'wrong membership accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.organify_move_task(a,src||'{"generation":1}',dst);
    raise exception 'invalid generation accepted';
  exception when sqlstate 'PT409' then null; end;
  assert not exists(select from public.organify_workspace_pull(w,m,'0',100));
  perform public.organify_cloud_set_quota(a,'workspace',w,1,true,false);
  begin
    perform public.organify_move_task(a,src,jsonb_set(dst,'{batch,0,ciphertext}',to_jsonb(repeat('x',1000001))));
    raise exception 'quota ignored';
  exception when sqlstate 'PT413' then null; end;
  assert not exists(select from public.organify_pull('0',100,a));
  assert not exists(select from public.organify_workspace_pull(w,m,'0',100));
  perform public.organify_move_task(a,src,dst);
  assert (select count(*)=1 from public.organify_pull('0',100,a) where ciphertext='delete');
  assert (select count(*)=1 from public.organify_workspace_pull(w,m,'0',100) where ciphertext='copy');
  begin
    perform public.organify_move_task(a,src,dst);
    raise exception 'duplicate transfer';
  exception when sqlstate 'PT409' then null; end;
  -- A second device has fresh target data but still sees the old source.
  select dst||jsonb_build_object('cursor',"cursor") into uploaded from public.organify_workspace_pull(w,m,'0',100);
  uploaded := jsonb_set(uploaded,'{batch,0,opId}',to_jsonb(gen_random_uuid()));
  src := jsonb_set(src,'{batch,0,opId}',to_jsonb(gen_random_uuid()));
  begin
    perform public.organify_move_task(a,src,uploaded);
    raise exception 'stale source accepted';
  exception when sqlstate 'PT409' then null; end;
  assert (select count(*)=1 from public.organify_workspace_pull(w,m,'0',100));
  select src||jsonb_build_object('cursor',"cursor") into src from public.organify_pull('0',100,a);
  perform public.organify_move_task(a,uploaded,src);
  assert (select count(*)=2 from public.organify_pull('0',100,a));
  assert (select count(*)=2 from public.organify_workspace_pull(w,m,'0',100));
  -- The target belongs to another account. Even two successful destination
  -- batches must be rolled back if the source cannot afford the tombstone.
  select membership_id into guest from public.organify_workspace_list() where id=other_space;
  perform public.organify_device_sync(a,other_space,guest,'guest','pc',0,'0',true);
  select jsonb_build_object('space',other_space,'membership',guest,'device','guest',
    'generation',0,'cursor','0','batch',jsonb_agg(jsonb_build_object('deviceId','guest',
    'opId',gen_random_uuid(),'ciphertext','copy '||n))) into dst from generate_series(1,101) n;
  select uploaded||jsonb_build_object('cursor',max("cursor"::bigint)::text)
    into src from public.organify_workspace_pull(w,m,'0',100);
  src := jsonb_set(src,'{batch,0,opId}',to_jsonb(gen_random_uuid()));
  begin
    perform public.organify_move_task(a,jsonb_set(src,'{batch,0,ciphertext}',to_jsonb(repeat('x',1000001))),dst);
    raise exception 'source quota ignored';
  exception when sqlstate 'PT413' then null; end;
  assert not exists(select from public.organify_workspace_pull(other_space,guest,'0',100));
  assert (select count(*)=2 from public.organify_workspace_pull(w,m,'0',100));
  perform public.organify_move_task(a,src,dst);
  select max("cursor"::bigint) into first_page from public.organify_workspace_pull(other_space,guest,'0',100);
  assert (select count(*)=100 from public.organify_workspace_pull(other_space,guest,'0',100));
  assert (select count(*)=1 from public.organify_workspace_pull(other_space,guest,first_page::text,100));
  assert (select count(*)=3 from public.organify_workspace_pull(w,m,'0',100));
  perform public.organify_device_panel(a,w,m,null,null,'two');
  begin
    perform public.organify_move_task(a,jsonb_build_object('device','one','generation',0,
      'batch',jsonb_build_array(jsonb_build_object('deviceId','one',
        'opId',gen_random_uuid(),'ciphertext','delete'))),uploaded);
    raise exception 'revoked device accepted';
  exception when sqlstate 'PT409' then assert sqlerrm='organify_rebuild_required'; end;
end;
$$;
rollback;
