-- Keep ids for retries, but release the encrypted payload and omit it from pulls.
alter table public.changes add column if not exists compacted boolean not null default false;
alter table public.organify_workspace_changes add column if not exists compacted boolean not null default false;

create or replace function public.organify_pull(after_cursor text, page_size integer, expected_user uuid)
returns table ("cursor" text, "opId" text, "deviceId" text, ciphertext text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform public.organify_check_sync_protocol();
  return query
  select c.seq::text, c.op_id::text, c.device_id, pg_catalog.convert_from(c.ciphertext, 'UTF8')
  from public.changes as c
  where c.user_id = expected_user and c.user_id = (select auth.uid())
    and c.seq > after_cursor::bigint and not c.compacted
  order by c.seq
  limit least(greatest(page_size, 1), 100);
end;
$$;

create or replace function public.organify_workspace_pull(space uuid, membership uuid, after_cursor text, page_size integer)
returns table ("cursor" text, "opId" text, "deviceId" text, ciphertext text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.organify_check_sync_protocol();
  if not exists (
    select 1 from public.organify_workspace_members
    where id = membership and workspace_id = space and user_id = auth.uid()
  ) then raise sqlstate '42501'; end if;
  return query
  select c.seq::text, c.op_id::text, c.device_id, c.ciphertext
  from public.organify_workspace_changes c
  where c.workspace_id = space and c.seq > after_cursor::bigint and not c.compacted
  order by c.seq
  limit least(greatest(page_size, 1), 100);
end;
$$;

-- Extend the existing usage RPC without changing its grants or any quotas.
create or replace function public.organify_cloud_usage(expected_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  admin boolean;
  personal jsonb;
  spaces jsonb;
  organify_bytes bigint;
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  select exists (select 1 from public.organify_cloud_admins where user_id = account) into admin;
  select jsonb_build_object('bytes', coalesce(sum(octet_length(c.ciphertext)), 0), 'operations', count(*))
  into personal from public.changes c where c.user_id = account and not c.compacted;

  select coalesce(jsonb_agg(jsonb_build_object(
    'membershipId', m.id, 'owned', w.owner_id = account,
    'bytes', usage.bytes, 'operations', usage.operations, 'mb', q.mb, 'hard', coalesce(q.hard,false)
  )), '[]'::jsonb) into spaces
  from public.organify_workspace_members m
  join public.organify_workspaces w on w.id = m.workspace_id
  left join public.organify_cloud_quotas q on q.scope = 'workspace' and q.target = w.id
  cross join lateral (
    select coalesce(sum(octet_length(c.ciphertext)), 0) as bytes, count(*) as operations
    from public.organify_workspace_changes c where c.workspace_id = m.workspace_id and not c.compacted
  ) usage
  where m.user_id = account;

  if admin then
    -- Count indexes and TOAST once, including optional push tables when installed.
    -- Other applications can share the public schema.
    select sum(pg_total_relation_size(c.oid)) into organify_bytes
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'S')
      and c.relname in (
        'changes', 'changes_seq_seq', 'key_envelopes',
        'organify_workspaces', 'organify_workspace_members', 'organify_workspace_invites',
        'organify_workspace_changes', 'organify_workspace_changes_seq_seq',
        'organify_cloud_quotas', 'organify_cloud_admins', 'organify_cloud_settings',
        'push_subscriptions', 'push_reminders', 'push_reminders_id_seq'
      );
  end if;

  return (select jsonb_build_object(
    'compaction', true,
    'organifyBytes', organify_bytes,
    'projectBytes', case when admin then pg_database_size(current_database()) end,
    'projectMB', case when admin then s.project_mb end,
    'projectHard', case when admin then s.project_hard end,
    'defaultMB', case when admin then s.account_mb end,
    'defaultHard', case when admin then s.account_hard end,
    'accountMB', case when a.target is null then s.account_mb else a.mb end,
    'accountHard', coalesce(a.hard, s.account_hard),
    'personalMB', p.mb, 'personalHard', coalesce(p.hard,false),
    'region', s.region, 'personal', personal, 'spaces', spaces
  ) from public.organify_cloud_settings s
    left join public.organify_cloud_quotas a on a.scope = 'account' and a.target = account
    left join public.organify_cloud_quotas p on p.scope = 'personal' and p.target = account);
end;
$$;

create or replace function public.organify_compact(expected_user uuid, space uuid, membership uuid,
  observed bigint[], discard bigint[], snapshots jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  actual bigint[];
  through_seq bigint := observed[cardinality(observed)];
  removed bigint;
  added bigint;
  affected integer;
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  perform public.organify_check_sync_protocol();
  if space is not null then
    perform pg_advisory_xact_lock(hashtextextended('workspace:' || space::text, 0));
    if not exists (
      select 1 from public.organify_workspaces w join public.organify_workspace_members m on m.workspace_id = w.id
      where w.id = space and w.owner_id = account and m.id = membership and m.user_id = account
    ) then raise sqlstate '42501'; end if;
  elsif membership is not null then raise sqlstate '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));

  if through_seq is null or coalesce(cardinality(discard),0) < 1
    or jsonb_typeof(snapshots) is distinct from 'array'
    or jsonb_array_length(snapshots) >= cardinality(discard)
    or cardinality(discard) >= cardinality(observed) + jsonb_array_length(snapshots)
    then raise sqlstate '22023'; end if;

  -- Active rows are immutable. Compare the entire prefix, even across paginated reads.
  -- Later pushes have greater sequence numbers and remain untouched.
  if space is null then
    select array_agg(c.seq order by c.seq), sum(octet_length(c.ciphertext)) filter (where d.seq is not null)
      into actual, removed from public.changes c
      left join unnest(discard) d(seq) on d.seq = c.seq
      where c.user_id = account and c.seq <= through_seq and not c.compacted;
  else
    select array_agg(c.seq order by c.seq), sum(octet_length(c.ciphertext)) filter (where d.seq is not null)
      into actual, removed from public.organify_workspace_changes c
      left join unnest(discard) d(seq) on d.seq = c.seq
      where c.workspace_id = space and c.seq <= through_seq and not c.compacted;
  end if;
  if actual is distinct from observed then raise sqlstate 'PT409' using message = 'organify_history_changed'; end if;
  select coalesce(sum(octet_length(e->>'ciphertext')),0) into added from jsonb_array_elements(snapshots) e;
  if removed is null or removed <= added or exists (
    select 1 from jsonb_array_elements(snapshots) e where coalesce(e->>'ciphertext','') = ''
  ) then raise sqlstate '22023'; end if;

  -- Append Yjs snapshots with fresh cursors so even partially caught-up clients see them.
  -- Any collision or invalid discard rolls back both operations.
  if space is null then
    insert into public.changes(user_id,op_id,device_id,ciphertext)
      select account,(e->>'opId')::uuid,e->>'deviceId',convert_to(e->>'ciphertext','UTF8')
      from jsonb_array_elements(snapshots) e;
    update public.changes c set ciphertext = ''::bytea, compacted = true
      from unnest(discard) d(seq)
      where c.user_id = account and c.seq <= through_seq and c.seq = d.seq and not c.compacted;
  else
    insert into public.organify_workspace_changes(workspace_id,op_id,device_id,ciphertext)
      select space,(e->>'opId')::uuid,e->>'deviceId',e->>'ciphertext'
      from jsonb_array_elements(snapshots) e;
    update public.organify_workspace_changes c set ciphertext = '', compacted = true
      from unnest(discard) d(seq)
      where c.workspace_id = space and c.seq <= through_seq and c.seq = d.seq and not c.compacted;
  end if;
  get diagnostics affected = row_count;
  if affected <> cardinality(discard) then raise sqlstate '22023'; end if;
  return removed - added;
end;
$$;
revoke all on function public.organify_compact(uuid,uuid,uuid,bigint[],bigint[],jsonb) from public, anon;
grant execute on function public.organify_compact(uuid,uuid,uuid,bigint[],bigint[],jsonb) to authenticated;
