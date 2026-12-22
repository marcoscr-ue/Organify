-- Disposable test database only. Exercise the same roles as PostgREST.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'), ('00000000-0000-4000-8000-000000000003');
insert into public.organify_cloud_admins values ('00000000-0000-4000-8000-000000000001');
set local role authenticated;
do $$
declare
  admin_id uuid := '00000000-0000-4000-8000-000000000001';
  owner_id uuid := '00000000-0000-4000-8000-000000000002';
  guest_id uuid := '00000000-0000-4000-8000-000000000003';
  space_id uuid := gen_random_uuid();
  membership uuid;
  stats jsonb;
begin
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform public.organify_cloud_configure(admin_id, 500, 35, ' Madrid ');
  stats := public.organify_cloud_usage(admin_id);
  assert (stats->>'projectBytes')::bigint > 0 and stats->>'projectMB' = '500';
  assert (stats->>'organifyBytes')::bigint between 1 and (stats->>'projectBytes')::bigint;
  assert stats->>'region' = 'Madrid' and stats->'spaces' = '[]'::jsonb;
  perform public.organify_push(jsonb_build_array(jsonb_build_object(
    'opId', gen_random_uuid(), 'deviceId', 'test', 'ciphertext', 'other'
  )), admin_id);
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform public.organify_workspace_create(space_id, owner_id, '{}', '{}');
  select membership_id into membership from public.organify_workspace_list();
  perform public.organify_workspace_push(space_id, membership, jsonb_build_array(
    jsonb_build_object('opId', gen_random_uuid(), 'deviceId', 'test', 'ciphertext', '1234')
  ));
  perform public.organify_push(jsonb_build_array(jsonb_build_object(
    'opId', gen_random_uuid(), 'deviceId', 'test', 'ciphertext', 'abc'
  )), owner_id);
  stats := public.organify_cloud_usage(owner_id);
  assert stats->>'projectBytes' is null and stats->>'projectMB' is null;
  assert stats->>'organifyBytes' is null and stats->>'projectHard' is null;
  assert not has_table_privilege('authenticated', 'public.organify_cloud_settings', 'select');
  assert stats->>'region' = 'Madrid';
  assert stats->>'accountMB' = '35' and stats->'personal' = '{"bytes":3,"operations":1}'::jsonb;
  assert stats->'spaces'->0->>'owned' = 'true' and stats->'spaces'->0->>'bytes' = '4';
  begin
    perform public.organify_cloud_usage(admin_id);
    raise exception 'account mismatch allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.organify_cloud_configure(owner_id, 1, 1, null);
    raise exception 'owner changed configuration';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.organify_cloud_admins values (owner_id);
    raise exception 'owner granted self admin';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', guest_id::text, true);
  assert public.organify_cloud_usage(guest_id)->'spaces' = '[]'::jsonb;
  assert not has_function_privilege('anon', 'public.organify_cloud_usage(uuid)', 'execute');
end;
$$;
reset role;
insert into public.organify_workspace_members (workspace_id, user_id, key_box)
select id, '00000000-0000-4000-8000-000000000003', '{}' from public.organify_workspaces
where owner_id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$
declare stats jsonb := public.organify_cloud_usage('00000000-0000-4000-8000-000000000003');
begin
  assert stats->'spaces'->0->>'owned' = 'false' and stats->'spaces'->0->>'bytes' = '4';
  assert stats->'personal'->>'bytes' = '0' and stats->>'projectBytes' is null;
end;
$$;
reset role;
delete from public.organify_workspace_members where user_id = '00000000-0000-4000-8000-000000000003';
set local role authenticated;
do $$
begin
  assert public.organify_cloud_usage('00000000-0000-4000-8000-000000000003')->'spaces' = '[]'::jsonb;
end;
$$;
rollback;
