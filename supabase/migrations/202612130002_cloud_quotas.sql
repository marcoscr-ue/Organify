-- Apply after 202612130001_cloud_usage.sql. Existing amounts remain advisory.
alter table public.organify_cloud_settings
  add column project_hard boolean not null default false,
  add column account_hard boolean not null default false;

-- No account row = inherit. A row with null MB explicitly exempts the account.
create table public.organify_cloud_quotas (
  scope text not null check (scope in ('account', 'personal', 'workspace')),
  user_id uuid references auth.users(id) on delete cascade,
  workspace_id uuid references public.organify_workspaces(id) on delete cascade,
  target uuid generated always as (coalesce(user_id, workspace_id)) stored,
  mb integer check (mb > 0),
  hard boolean not null,
  managed boolean not null,
  primary key (scope, target),
  check ((scope = 'workspace' and user_id is null and workspace_id is not null)
    or (scope <> 'workspace' and user_id is not null and workspace_id is null)),
  check (mb is not null or (scope = 'account' and not hard))
);
alter table public.organify_cloud_quotas enable row level security;
revoke all on public.organify_cloud_quotas from public, anon, authenticated;
create index organify_workspaces_owner on public.organify_workspaces(owner_id);

create function public.organify_cloud_defaults(expected_user uuid, project_mb integer, project_hard boolean,
  account_mb integer, account_hard boolean, region text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Performs the existing account and administrator checks, locks the singleton.
  perform public.organify_cloud_configure(expected_user, project_mb, account_mb, region);
  update public.organify_cloud_settings set
    project_hard = organify_cloud_defaults.project_mb is not null and organify_cloud_defaults.project_hard,
    account_hard = organify_cloud_defaults.account_mb is not null and organify_cloud_defaults.account_hard;
end;
$$;

create function public.organify_cloud_set_quota(expected_user uuid, kind text, subject uuid,
  amount integer, blocking boolean, reset_quota boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  owner uuid;
  admin boolean;
  ceiling_mb integer;
begin
  if actor is null or actor is distinct from expected_user then raise sqlstate '42501'; end if;
  if kind is null or kind not in ('account','personal','workspace') or subject is null
    or reset_quota is null or blocking is null then raise sqlstate '22023'; end if;
  select exists (select 1 from public.organify_cloud_admins where user_id = actor) into admin;
  if kind = 'workspace' then
    select owner_id into owner from public.organify_workspaces where id = subject;
  else
    owner := subject;
  end if;
  if owner is null or (not admin and (kind = 'account' or owner <> actor)) then raise sqlstate '42501'; end if;

  -- Same ordering as uploads. Serialize the owner's Personal and all their spaces.
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select case when q.target is null then s.account_mb else q.mb end into ceiling_mb
    from public.organify_cloud_settings s left join public.organify_cloud_quotas q
      on q.scope = 'account' and q.target = owner for share of s;
  if not admin and exists (select 1 from public.organify_cloud_quotas
    where scope = kind and target = subject and managed) then raise sqlstate '42501'; end if;
  if reset_quota then
    delete from public.organify_cloud_quotas where scope = kind and target = subject;
    return;
  end if;
  if not admin and amount > ceiling_mb then raise sqlstate '22023'; end if;
  insert into public.organify_cloud_quotas (scope,user_id,workspace_id,mb,hard,managed)
    values (kind, case when kind <> 'workspace' then subject end,
      case when kind = 'workspace' then subject end, amount, blocking, admin)
    on conflict (scope,target) do update set mb = excluded.mb, hard = excluded.hard, managed = excluded.managed;
end;
$$;

-- Only fetched on demand. No encrypted names, content, keys or invitations.
create function public.organify_cloud_directory(expected_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  admin boolean;
begin
  if actor is null or actor is distinct from expected_user then raise sqlstate '42501'; end if;
  select exists (select 1 from public.organify_cloud_admins where user_id = actor) into admin;
  return (
    with owners as (
      select u.id, case when admin then u.email::text end as email,
        coalesce((select sum(octet_length(c.ciphertext)) from public.changes c where c.user_id = u.id),0) as bytes
      from auth.users u where admin or u.id = actor
    ), spaces as (
      select 'personal' as kind, o.id, o.id as owner, o.email, o.bytes from owners o
      union all
      select 'workspace', w.id, o.id, o.email,
        coalesce((select sum(octet_length(c.ciphertext)) from public.organify_workspace_changes c
          where c.workspace_id = w.id),0)
      from owners o join public.organify_workspaces w on w.owner_id = o.id
    ), rows as (
      select * from spaces
      union all
      select 'account', owner, owner, email, sum(bytes) from spaces where admin group by owner, email
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'kind', r.kind, 'id', r.id, 'owner', r.owner, 'email', r.email, 'bytes', r.bytes,
      'inherited', q.target is null and r.kind = 'account',
      'managed', coalesce(q.managed,false),
      'mb', case when r.kind = 'account' and q.target is null then s.account_mb else q.mb end,
      'hard', coalesce(q.hard, r.kind = 'account' and s.account_hard)
    ) order by r.email, r.owner, r.kind, r.id),'[]'::jsonb)
    from rows r cross join public.organify_cloud_settings s
      left join public.organify_cloud_quotas q on q.scope = r.kind and q.target = r.id
  );
end;
$$;

-- Keep the existing RPC and response fields for clients using the first migration.
create or replace function public.organify_cloud_usage(expected_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  admin boolean;
  personal jsonb;
  spaces jsonb;
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  select exists (select 1 from public.organify_cloud_admins where user_id = account) into admin;
  select jsonb_build_object('bytes', coalesce(sum(octet_length(c.ciphertext)), 0), 'operations', count(*))
  into personal from public.changes c where c.user_id = account;

  select coalesce(jsonb_agg(jsonb_build_object(
    'membershipId', m.id, 'owned', w.owner_id = account,
    'bytes', usage.bytes, 'operations', usage.operations, 'mb', q.mb, 'hard', coalesce(q.hard,false)
  )), '[]'::jsonb) into spaces
  from public.organify_workspace_members m
  join public.organify_workspaces w on w.id = m.workspace_id
  left join public.organify_cloud_quotas q on q.scope = 'workspace' and q.target = w.id
  cross join lateral (
    select coalesce(sum(octet_length(c.ciphertext)), 0) as bytes, count(*) as operations
    from public.organify_workspace_changes c where c.workspace_id = m.workspace_id
  ) usage
  where m.user_id = account;

  return (select jsonb_build_object(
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

-- Private helper, called after authorization and before allocating sequence numbers.
-- Serializing per owner prevents two spaces from spending the same remaining quota.
create function public.organify_cloud_check_batch(owner uuid, space uuid, batch jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  incoming bigint;
  fresh jsonb;
  project_limit bigint;
  account_limit bigint;
  space_limit bigint;
  used bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  -- Preserve the first copy and original order. Retries already committed always succeed.
  with entries as (
    select distinct on ((entry->>'opId')::uuid) entry, n, (entry->>'opId')::uuid as id
    from jsonb_array_elements(batch) with ordinality as x(entry,n)
    order by (entry->>'opId')::uuid, n
  )
  select jsonb_agg(e.entry order by e.n), sum(octet_length(e.entry->>'ciphertext'))
  into fresh, incoming from entries e
  where case when space is null then not exists (
    select 1 from public.changes c where c.user_id = owner and c.op_id = e.id
  ) else not exists (
    select 1 from public.organify_workspace_changes c where c.workspace_id = space and c.op_id = e.id
  ) end;
  if fresh is null then return '[]'::jsonb; end if;

  select case when s.project_hard then s.project_mb * 1000000::bigint end,
    case when a.target is null then (case when s.account_hard then s.account_mb end)
         when a.hard then a.mb end * 1000000::bigint,
    case when q.hard then q.mb * 1000000::bigint end
    into project_limit, account_limit, space_limit
  from public.organify_cloud_settings s
  left join public.organify_cloud_quotas a on a.scope = 'account' and a.target = owner
  left join public.organify_cloud_quotas q on q.scope = (case when space is null then 'personal' else 'workspace' end)
    and q.target = coalesce(space, owner)
  for share of s;

  if space_limit is not null then
    if space is null then
      select sum(octet_length(ciphertext)) into used from public.changes where user_id = owner;
    else
      select sum(octet_length(ciphertext)) into used from public.organify_workspace_changes where workspace_id = space;
    end if;
    if coalesce(used,0) + incoming > space_limit then
      raise sqlstate 'PT413' using message = 'organify_quota_space';
    end if;
  end if;
  if account_limit is not null then
    select coalesce((select sum(octet_length(ciphertext)) from public.changes where user_id = owner),0)
      + coalesce((select sum(octet_length(c.ciphertext)) from public.organify_workspaces w
        join public.organify_workspace_changes c on c.workspace_id = w.id where w.owner_id = owner),0)
    into used;
    if used + incoming > account_limit then
      raise sqlstate 'PT413' using message = 'organify_quota_account';
    end if;
  end if;
  if project_limit is not null then
    perform pg_advisory_xact_lock(hashtextextended('organify:cloud:project', 0));
    -- Admission budget, not a physical disk cap. PostgreSQL also allocates pages and indexes.
    if pg_database_size(current_database()) + incoming > project_limit then
      raise sqlstate 'PT413' using message = 'organify_quota_project';
    end if;
  end if;
  return fresh;
end;
$$;
revoke all on function public.organify_cloud_check_batch(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.organify_push(batch jsonb, expected_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  perform public.organify_check_sync_protocol();
  if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch) > 100
    then raise sqlstate '22023'; end if;
  batch := public.organify_cloud_check_batch(account, null, batch);
  insert into public.changes (user_id, op_id, device_id, ciphertext)
  select account, (entry->>'opId')::uuid, entry->>'deviceId', pg_catalog.convert_to(entry->>'ciphertext', 'UTF8')
  from pg_catalog.jsonb_array_elements(batch) as entry
  on conflict (user_id, op_id) do nothing;
end;
$$;

create or replace function public.organify_workspace_push(space uuid, membership uuid, batch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  perform public.organify_check_sync_protocol();
  if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch) > 100
    then raise sqlstate '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('workspace:' || space::text, 0));
  select w.owner_id into owner from public.organify_workspace_members m
    join public.organify_workspaces w on w.id = m.workspace_id
    where m.id = membership and m.workspace_id = space and m.user_id = auth.uid();
  if owner is null then raise sqlstate '42501'; end if;
  batch := public.organify_cloud_check_batch(owner, space, batch);
  insert into public.organify_workspace_changes (workspace_id, op_id, device_id, ciphertext)
  select space, (entry->>'opId')::uuid, entry->>'deviceId', entry->>'ciphertext'
  from pg_catalog.jsonb_array_elements(batch) as entry
  on conflict (workspace_id, op_id) do nothing;
end;
$$;

revoke all on function public.organify_cloud_defaults(uuid, integer, boolean, integer, boolean, text),
  public.organify_cloud_directory(uuid),
  public.organify_cloud_set_quota(uuid, text, uuid, integer, boolean, boolean) from public, anon;
grant execute on function public.organify_cloud_defaults(uuid, integer, boolean, integer, boolean, text),
  public.organify_cloud_directory(uuid),
  public.organify_cloud_set_quota(uuid, text, uuid, integer, boolean, boolean) to authenticated;
