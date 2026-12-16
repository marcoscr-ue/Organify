begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000081'),('00000000-0000-4000-8000-000000000082');
set local role authenticated;
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000081';
 b uuid:='00000000-0000-4000-8000-000000000082';
 w uuid:=gen_random_uuid();
 m uuid;
 info jsonb;
 rows_seen bigint[];
 batch jsonb:='[{"deviceId":"old","opId":"00000000-0000-4000-8000-000000000001","ciphertext":"content"}]';
 receipt jsonb:='{"deviceId":"purge","opId":"test","ciphertext":"sealed"}';
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.organify_workspace_create(w,a,'{}','{}');
 perform public.organify_push(batch,a);
 select array_agg("cursor"::bigint) into rows_seen from public.organify_pull('0',100,a);
 info:=public.organify_device_panel(a,null,null);
 assert info->>'days'='7' and info->>'ready'='false';
 assert info->>'compatible'='false' and info->'devices'->0->>'version' is null;
 begin
   perform public.organify_device_panel(a,null,null,null,true);
   raise exception 'unknown legacy device did not block activation';
 exception when sqlstate 'PT409' then null; end;
 assert public.organify_device_panel(a,null,null)->>'enabled'='false';
 perform set_config('request.headers','{"x-organify-version":"0.23.0"}',true);
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[1]::text,true);
 assert public.organify_device_panel(a,null,null)->>'compatible'='false';
 info:=public.organify_device_panel(a,null,null,null,null,'old');
 assert info->>'compatible'='true';
 -- Unlinking one device must not enable the space-wide legacy upload ban.
 begin
   perform public.organify_push(batch,a);
   raise exception 'unlinked legacy writer allowed';
 exception when sqlstate 'PT409' then null; end;
 perform public.organify_push('[{"deviceId":"second","opId":"00000000-0000-4000-8000-000000000091","ciphertext":"second"}]',a);
 assert public.organify_device_panel(a,null,null)->>'compatible'='false';
 select array_agg("cursor"::bigint order by "cursor"::bigint) into rows_seen from public.organify_pull('0',100,a);
 perform public.organify_device_sync(a,null,null,'second','pc',0,rows_seen[2]::text,true);
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[2]::text,true);
 info:=public.organify_device_panel(a,null,null,null,true);
 assert info->>'ready'='true';
 begin
   perform public.organify_device_sync(a,null,null,'now','pc',0,'0',true,false,'{}');
   raise exception 'partial local rebuild accepted';
 exception when sqlstate 'PT409' then null; end;
 begin
   perform public.organify_device_panel(a,null,null,-1);
   raise exception 'invalid retention period';
 exception when check_violation then null; end;
 begin
   perform public.organify_push(batch,a);
   raise exception 'old writer allowed';
 exception when sqlstate 'PT426' then null; end;
 perform set_config('request.headers','{"x-organify-version":"0.22.9"}',true);
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[2]::text,true);
 info:=public.organify_device_panel(a,null,null);
 assert info->>'ready'='false' and info->'devices' @> '[{"version":"0.22.9","compatible":false}]'::jsonb;
 begin
   perform public.organify_purge(a,null,null,rows_seen,rows_seen,receipt,0,7);
   raise exception 'downgrade allowed purge';
 exception when sqlstate 'PT409' then null; end;
 perform set_config('request.headers','{"x-organify-version":"0.23.0"}',true);
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[2]::text,true);
 assert public.organify_device_panel(a,null,null)->>'ready'='true';
 begin
   perform public.organify_purge(a,null,null,rows_seen,rows_seen,receipt,0,7);
   raise exception 'early purge';
 exception when invalid_parameter_value then null; end;
 perform public.organify_device_panel(a,null,null,0);
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[2]::text,false);
 begin
   perform public.organify_purge(a,null,null,rows_seen,rows_seen,receipt,0,0);
   raise exception 'dirty replica';
 exception when sqlstate 'PT409' then null; end;
 perform public.organify_device_sync(a,null,null,'now','pc',0,rows_seen[2]::text,true);
 begin
   perform public.organify_purge(a,null,null,array[0::bigint],rows_seen,receipt,0,0);
   raise exception 'stale analysis';
 exception when sqlstate 'PT409' then null; end;
 assert public.organify_purge(a,null,null,rows_seen,rows_seen,receipt,0,0)=13;
 assert not exists(select from public.organify_pull('0',100,a));
 perform set_config('request.headers','{"x-organify-device":"now","x-organify-generation":"0"}',true);
 begin
   perform public.organify_push(batch,a);
   raise exception 'stale push';
 exception when sqlstate 'PT409' then null; end;
 info:=public.organify_device_sync(a,null,null,'now','pc',0,'0',true);
 assert info->'receipts'->0=receipt and info->>'generation'='1';
 assert public.organify_device_sync(a,null,null,'old','pc',0,'0',true)->>'revoked'='true';
 perform public.organify_device_sync(a,null,null,'old','pc',1,'0',true,true);
 perform public.organify_device_sync(a,null,null,'now','pc',1,'0',true);
 perform set_config('request.headers','{"x-organify-device":"now","x-organify-generation":"1"}',true);
 perform public.organify_push(batch,a);
 assert not exists(select from public.organify_pull('0',100,a));
 assert not has_function_privilege('authenticated','public.organify_personal_insert(jsonb,uuid)','execute');
 assert not has_table_privilege('authenticated','public.organify_devices','select');
end;
$$;
reset role;
insert into public.organify_workspace_members(workspace_id,user_id,key_box)
select id,'00000000-0000-4000-8000-000000000082','{}' from public.organify_workspaces where owner_id='00000000-0000-4000-8000-000000000081';
set local role authenticated;
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000081';
 b uuid:='00000000-0000-4000-8000-000000000082';
 w uuid;
 m uuid;
 n uuid;
 history bigint[];
 batch jsonb:='[{"deviceId":"pc","opId":"00000000-0000-4000-8000-000000000001","ciphertext":"shared"}]';
 receipt jsonb:='{"deviceId":"purge","opId":"test","ciphertext":"sealed"}';
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 select id,membership_id into w,m from public.organify_workspace_list();
 perform set_config('request.headers','{"x-organify-version":"0.23.1"}',true);
 perform public.organify_workspace_push(w,m,batch);
 select array_agg("cursor"::bigint) into history from public.organify_workspace_pull(w,m,'0',100);
 perform public.organify_device_sync(a,w,m,'pc','pc',0,history[1]::text,true);
 assert public.organify_device_panel(a,w,m)->>'missingMembers'='1';
 begin
   perform public.organify_device_panel(a,w,m,0,true);
   raise exception 'unregistered member did not block activation';
 exception when sqlstate 'PT409' then null; end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 select membership_id into n from public.organify_workspace_list();
 perform set_config('request.headers','{"x-organify-version":"0.9.9"}',true);
 perform public.organify_device_sync(b,w,n,'mobile','mobile',0,history[1]::text,true);
 assert jsonb_array_length(public.organify_device_panel(b,w,n)->'devices')=1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 assert public.organify_device_panel(a,w,m)->>'compatible'='false';
 begin
   perform public.organify_device_panel(a,w,m,0,true);
   raise exception 'old member version allowed';
 exception when sqlstate 'PT409' then null; end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.headers','{"x-organify-version":"0.23.0-rc.1"}',true);
 perform public.organify_device_sync(b,w,n,'mobile','mobile',0,history[1]::text,true);
 assert public.organify_device_panel(b,w,n)->'devices'->0->>'compatible'='false';
 perform set_config('request.headers','{"x-organify-version":"0.100.0"}',true);
 perform public.organify_device_sync(b,w,n,'mobile','mobile',0,history[1]::text,true);
 begin
   perform public.organify_device_panel(b,w,n,0,true);
   raise exception 'guest manages retention';
 exception when insufficient_privilege then null; end;
 begin
   perform public.organify_purge(b,w,n,history,history,receipt,0,0);
   raise exception 'guest purged';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 assert public.organify_device_panel(a,w,m,0,true)->>'ready'='true';
 assert public.organify_purge(a,w,m,history,history,receipt,0,0)=6;
 assert not exists(select from public.organify_workspace_pull(w,m,'0',100));
end;
$$;
rollback;
