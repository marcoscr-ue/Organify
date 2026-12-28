-- Organify: script unificado de instalación inicial para un proyecto NUEVO y vacío de Supabase.
-- NO ejecutar en proyectos que ya tengan migraciones aplicadas (usa los archivos de supabase/migrations/).
-- Incluye en orden: 202611150001_sync.sql, 202611160001_sync_protocol.sql, 202611250001_shared_workspaces.sql, 202612130001_cloud_usage.sql, 202612130002_cloud_quotas.sql, 202612130003_cloud_settings_save.sql, 202612130004_cloud_limit.sql, 202612130005_cloud_breakdown.sql, 202612130006_cloud_compaction.sql, 202612130007_device_purge.sql, 202612130008_device_versions.sql, 202612160001_task_move.sql.
-- Los avisos push (202611240001_push_reminders.sql y push-schedule.sql) son opcionales y se configuran aparte.
-- Guía paso a paso: docs/SUPABASE.md


-- === 202611150001_sync.sql ===
create table public.changes (
  seq bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  op_id uuid not null,
  device_id text not null,
  ciphertext bytea not null,
  created_at timestamptz not null default now(),
  unique (user_id, op_id)
);

create index changes_user_seq on public.changes (user_id, seq);
alter table public.changes enable row level security;
revoke all on public.changes from public, anon, authenticated;
grant select on public.changes to authenticated;
create policy "Read own changes" on public.changes for select to authenticated
  using (user_id = (select auth.uid()));

create table public.key_envelopes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  envelope jsonb not null
);
alter table public.key_envelopes enable row level security;
revoke all on public.key_envelopes from public, anon, authenticated;
grant select, insert on public.key_envelopes to authenticated;
create policy "Read own envelope" on public.key_envelopes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Create own envelope" on public.key_envelopes for insert to authenticated
  with check (user_id = (select auth.uid()));

create function public.organify_push(batch jsonb, expected_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user then raise exception 'Authentication required'; end if;
  if jsonb_array_length(batch) > 100 then raise exception 'Batch too large'; end if;
  -- Allocate sequence numbers in commit order for each account.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account::text, 0));
  insert into public.changes (user_id, op_id, device_id, ciphertext)
  select account, (entry->>'opId')::uuid, entry->>'deviceId',
         pg_catalog.convert_to(entry->>'ciphertext', 'UTF8')
  from pg_catalog.jsonb_array_elements(batch) as entry
  on conflict (user_id, op_id) do nothing;
end;
$$;

create function public.organify_pull(after_cursor text, page_size integer, expected_user uuid)
returns table ("cursor" text, "opId" text, "deviceId" text, ciphertext text)
language sql stable security invoker set search_path = '' as $$
  select c.seq::text, c.op_id::text, c.device_id, pg_catalog.convert_from(c.ciphertext, 'UTF8')
  from public.changes as c
  where c.user_id = expected_user and c.user_id = (select auth.uid())
    and c.seq > after_cursor::bigint
  order by c.seq
  limit least(greatest(page_size, 1), 100);
$$;

revoke all on function public.organify_push(jsonb, uuid) from public, anon;
revoke all on function public.organify_pull(text, integer, uuid) from public, anon;
grant execute on function public.organify_push(jsonb, uuid) to authenticated;
grant execute on function public.organify_pull(text, integer, uuid) to authenticated;
alter publication supabase_realtime add table public.changes;

-- === 202611160001_sync_protocol.sql ===
-- Clients before 0.4.0 omit the header and use protocol 1.
create function public.organify_check_sync_protocol()
returns void language plpgsql stable set search_path = '' as $$
declare
  protocol text := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb
      ->> 'x-organify-sync-protocol',
    '1'
  );
  minimum_protocol constant integer := 1;
  maximum_protocol constant integer := 1;
begin
  if protocol !~ '^[1-9][0-9]{0,8}$' then
    raise sqlstate 'PT426' using message = 'Organify sync protocol is unsupported';
  end if;
  if protocol::integer not between minimum_protocol and maximum_protocol then
    raise sqlstate 'PT426' using message = 'Organify sync protocol is unsupported';
  end if;
end;
$$;

revoke all on function public.organify_check_sync_protocol() from public, anon;
grant execute on function public.organify_check_sync_protocol() to authenticated;

create or replace function public.organify_push(batch jsonb, expected_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user then raise exception 'Authentication required'; end if;
  perform public.organify_check_sync_protocol();
  if jsonb_array_length(batch) > 100 then raise exception 'Batch too large'; end if;
  -- Allocate sequence numbers in commit order for each account.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account::text, 0));
  insert into public.changes (user_id, op_id, device_id, ciphertext)
  select account, (entry->>'opId')::uuid, entry->>'deviceId',
         pg_catalog.convert_to(entry->>'ciphertext', 'UTF8')
  from pg_catalog.jsonb_array_elements(batch) as entry
  on conflict (user_id, op_id) do nothing;
end;
$$;

create or replace function public.organify_pull(after_cursor text, page_size integer, expected_user uuid)
returns table ("cursor" text, "opId" text, "deviceId" text, ciphertext text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform public.organify_check_sync_protocol();
  return query
  select c.seq::text, c.op_id::text, c.device_id, pg_catalog.convert_from(c.ciphertext, 'UTF8')
  from public.changes as c
  where c.user_id = expected_user and c.user_id = (select auth.uid())
    and c.seq > after_cursor::bigint
  order by c.seq
  limit least(greatest(page_size, 1), 100);
end;
$$;

-- === 202611250001_shared_workspaces.sql ===
create table public.organify_workspaces (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  encrypted_name jsonb not null
);

create table public.organify_workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.organify_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  key_box jsonb not null,
  unique (workspace_id, user_id)
);
create index organify_workspace_members_user on public.organify_workspace_members (user_id);

create table public.organify_workspace_invites (
  id uuid primary key,
  workspace_id uuid not null references public.organify_workspaces(id) on delete cascade,
  recipient text not null,
  proof text not null,
  key_box jsonb not null,
  expires_at timestamptz not null default now() + interval '48 hours',
  unique (workspace_id, recipient)
);

create table public.organify_workspace_changes (
  seq bigint generated always as identity primary key,
  workspace_id uuid not null references public.organify_workspaces(id) on delete cascade,
  op_id uuid not null,
  device_id text not null,
  ciphertext text not null,
  unique (workspace_id, op_id)
);
create index organify_workspace_changes_cursor on public.organify_workspace_changes (workspace_id, seq);

alter table public.organify_workspaces enable row level security;
alter table public.organify_workspace_members enable row level security;
alter table public.organify_workspace_invites enable row level security;
alter table public.organify_workspace_changes enable row level security;
revoke all on public.organify_workspaces, public.organify_workspace_members,
  public.organify_workspace_invites, public.organify_workspace_changes from public, anon, authenticated;

create function public.organify_workspace_list()
returns table (id uuid, membership_id uuid, is_owner boolean, encrypted_name jsonb, key_box jsonb)
language sql stable security definer set search_path = '' as $$
  select w.id, m.id, w.owner_id = m.user_id, w.encrypted_name, m.key_box
  from public.organify_workspace_members m
  join public.organify_workspaces w on w.id = m.workspace_id
  where m.user_id = (select auth.uid())
  order by w.id;
$$;

create function public.organify_workspace_create(space uuid, expected_user uuid, name_box jsonb, own_key_box jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  insert into public.organify_workspaces (id, owner_id, encrypted_name)
  values (space, account, name_box);
  insert into public.organify_workspace_members (workspace_id, user_id, key_box)
  values (space, account, own_key_box);
end;
$$;

create function public.organify_workspace_invite(space uuid, invite uuid, email text, invite_proof text, invite_box jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace:' || space::text, 0));
  if not exists (
    select 1 from public.organify_workspaces where id = space and owner_id = auth.uid()
  ) then raise sqlstate '42501'; end if;
  if invite_proof !~ '^[0-9a-f]{64}$' or length(trim(email)) not between 3 and 254
    then raise sqlstate '22023'; end if;
  insert into public.organify_workspace_invites (id, workspace_id, recipient, proof, key_box)
  values (invite, space, lower(trim(email)), invite_proof, invite_box)
  on conflict (workspace_id, recipient) do update set
    id = excluded.id, proof = excluded.proof, key_box = excluded.key_box,
    expires_at = excluded.expires_at;
end;
$$;

create function public.organify_workspace_read_invite(invite uuid, invite_proof text)
returns table (workspace_id uuid, key_box jsonb)
language sql stable security definer set search_path = '' as $$
  select i.workspace_id, i.key_box
  from public.organify_workspace_invites i
  join auth.users u on u.id = (select auth.uid())
  where i.id = invite and i.proof = invite_proof and i.expires_at > now()
    and i.recipient = lower(u.email) and u.email_confirmed_at is not null;
$$;

create function public.organify_workspace_accept(space uuid, invite uuid, invite_proof text, expected_user uuid, own_key_box jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user then raise sqlstate '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace:' || space::text, 0));
  delete from public.organify_workspace_invites i using auth.users u
  where i.id = invite and i.workspace_id = space and i.proof = invite_proof
    and i.expires_at > now() and u.id = account and u.email_confirmed_at is not null
    and i.recipient = lower(u.email);
  if not found then raise sqlstate '42501'; end if;
  insert into public.organify_workspace_members (workspace_id, user_id, key_box)
  values (space, account, own_key_box)
  on conflict (workspace_id, user_id) do nothing;
end;
$$;

create function public.organify_workspace_members_list(space uuid)
returns table (membership_id uuid, email text)
language sql stable security definer set search_path = '' as $$
  select m.id, u.email::text
  from public.organify_workspaces w
  join public.organify_workspace_members m on m.workspace_id = w.id and m.user_id <> w.owner_id
  join auth.users u on u.id = m.user_id
  where w.id = space and w.owner_id = (select auth.uid())
  order by u.email;
$$;

create function public.organify_workspace_remove_member(space uuid, membership uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare recipient_email text;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace:' || space::text, 0));
  delete from public.organify_workspace_members m using public.organify_workspaces w, auth.users u
  where w.id = space and w.owner_id = auth.uid() and m.workspace_id = w.id
    and m.id = membership and m.user_id <> w.owner_id and u.id = m.user_id
  returning lower(u.email) into recipient_email;
  if not found then raise sqlstate '42501'; end if;
  delete from public.organify_workspace_invites i
  where i.workspace_id = space and i.recipient = recipient_email;
end;
$$;

create function public.organify_workspace_push(space uuid, membership uuid, batch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.organify_check_sync_protocol();
  if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch) > 100
    then raise sqlstate '22023'; end if;
  -- Allocate cursors in commit order and serialize writes with removal.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace:' || space::text, 0));
  if not exists (
    select 1 from public.organify_workspace_members
    where id = membership and workspace_id = space and user_id = auth.uid()
  ) then raise sqlstate '42501'; end if;
  insert into public.organify_workspace_changes (workspace_id, op_id, device_id, ciphertext)
  select space, (entry->>'opId')::uuid, entry->>'deviceId', entry->>'ciphertext'
  from pg_catalog.jsonb_array_elements(batch) as entry
  on conflict (workspace_id, op_id) do nothing;
end;
$$;

create function public.organify_workspace_pull(space uuid, membership uuid, after_cursor text, page_size integer)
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
  where c.workspace_id = space and c.seq > after_cursor::bigint
  order by c.seq
  limit least(greatest(page_size, 1), 100);
end;
$$;

revoke all on function public.organify_workspace_list(),
  public.organify_workspace_create(uuid, uuid, jsonb, jsonb),
  public.organify_workspace_invite(uuid, uuid, text, text, jsonb),
  public.organify_workspace_read_invite(uuid, text),
  public.organify_workspace_accept(uuid, uuid, text, uuid, jsonb),
  public.organify_workspace_members_list(uuid),
  public.organify_workspace_remove_member(uuid, uuid),
  public.organify_workspace_push(uuid, uuid, jsonb),
  public.organify_workspace_pull(uuid, uuid, text, integer)
from public, anon, authenticated;

grant execute on function public.organify_workspace_list(),
  public.organify_workspace_create(uuid, uuid, jsonb, jsonb),
  public.organify_workspace_invite(uuid, uuid, text, text, jsonb),
  public.organify_workspace_read_invite(uuid, text),
  public.organify_workspace_accept(uuid, uuid, text, uuid, jsonb),
  public.organify_workspace_members_list(uuid),
  public.organify_workspace_remove_member(uuid, uuid),
  public.organify_workspace_push(uuid, uuid, jsonb),
  public.organify_workspace_pull(uuid, uuid, text, integer)
to authenticated;

-- === 202612130001_cloud_usage.sql ===
-- Optional statistics, independent of the sync protocol. Only SQL operators
-- can grant project administration. Workspace ownership never grants it.
create table public.organify_cloud_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.organify_cloud_settings (
  singleton boolean primary key default true check (singleton),
  project_mb integer check (project_mb > 0),
  account_mb integer check (account_mb > 0),
  region text check (length(region) <= 80)
);
alter table public.organify_cloud_admins enable row level security;
alter table public.organify_cloud_settings enable row level security;
revoke all on public.organify_cloud_admins, public.organify_cloud_settings
  from public, anon, authenticated;
insert into public.organify_cloud_settings default values;

create function public.organify_cloud_usage(expected_user uuid)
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
    'bytes', usage.bytes, 'operations', usage.operations
  )), '[]'::jsonb) into spaces
  from public.organify_workspace_members m
  join public.organify_workspaces w on w.id = m.workspace_id
  cross join lateral (
    select coalesce(sum(octet_length(c.ciphertext)), 0) as bytes, count(*) as operations
    from public.organify_workspace_changes c where c.workspace_id = m.workspace_id
  ) usage
  where m.user_id = account;

  return (select jsonb_build_object(
    'projectBytes', case when admin then pg_database_size(current_database()) end,
    'projectMB', case when admin then project_mb end,
    'accountMB', account_mb, 'region', region,
    'personal', personal, 'spaces', spaces
  ) from public.organify_cloud_settings);
end;
$$;

-- Reference amounts in decimal MB. No changes to write permissions or history.
create function public.organify_cloud_configure(expected_user uuid, project_mb integer, account_mb integer, region text)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user or not exists (
    select 1 from public.organify_cloud_admins where user_id = account
  ) then raise sqlstate '42501'; end if;
  update public.organify_cloud_settings set
    project_mb = organify_cloud_configure.project_mb,
    account_mb = organify_cloud_configure.account_mb,
    region = nullif(trim(organify_cloud_configure.region), '');
end;
$$;

revoke all on function public.organify_cloud_usage(uuid),
  public.organify_cloud_configure(uuid, integer, integer, text) from public, anon;
grant execute on function public.organify_cloud_usage(uuid),
  public.organify_cloud_configure(uuid, integer, integer, text) to authenticated;

-- === 202612130002_cloud_quotas.sql ===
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

-- === 202612130003_cloud_settings_save.sql ===
-- Apply after 202612130002_cloud_quotas.sql. Target the single settings row
-- explicitly so API sessions using safeupdate can save the project defaults.
create or replace function public.organify_cloud_configure(
  expected_user uuid, project_mb integer, account_mb integer, region text
)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user or not exists (
    select 1 from public.organify_cloud_admins where user_id = account
  ) then raise sqlstate '42501'; end if;

  update public.organify_cloud_settings as s set
    project_mb = organify_cloud_configure.project_mb,
    account_mb = organify_cloud_configure.account_mb,
    region = nullif(trim(organify_cloud_configure.region), '')
  where s.singleton is true;
  if not found then raise sqlstate 'P0002' using message = 'organify_cloud_settings_missing'; end if;
end;
$$;

create or replace function public.organify_cloud_defaults(
  expected_user uuid, project_mb integer, project_hard boolean,
  account_mb integer, account_hard boolean, region text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The existing RPC verifies the administrator and locks the same row
  -- for the duration of this transaction.
  perform public.organify_cloud_configure(expected_user, project_mb, account_mb, region);
  update public.organify_cloud_settings as s set
    project_hard = s.project_mb is not null and organify_cloud_defaults.project_hard,
    account_hard = s.account_mb is not null and organify_cloud_defaults.account_hard
  where s.singleton is true;
end;
$$;

revoke all on function public.organify_cloud_configure(uuid, integer, integer, text),
  public.organify_cloud_defaults(uuid, integer, boolean, integer, boolean, text) from public, anon;
grant execute on function public.organify_cloud_configure(uuid, integer, integer, text),
  public.organify_cloud_defaults(uuid, integer, boolean, integer, boolean, text) to authenticated;

-- === 202612130004_cloud_limit.sql ===
-- Apply after 202612130003_cloud_settings_save.sql. The global limit is
-- always enforced. Account and workspace quotas retain their existing modes.
update public.organify_cloud_settings
set project_mb = coalesce(project_mb, 500), project_hard = true
where singleton is true;

alter table public.organify_cloud_settings
  alter column project_mb set default 500,
  alter column project_mb set not null,
  alter column project_hard set default true,
  add constraint organify_global_limit_required check (project_hard is true);

-- Keep both signatures for clients installed before the global limit.
create or replace function public.organify_cloud_configure(
  expected_user uuid, project_mb integer, account_mb integer, region text
)
returns void language plpgsql security definer set search_path = '' as $$
declare account uuid := auth.uid();
begin
  if account is null or account is distinct from expected_user or not exists (
    select 1 from public.organify_cloud_admins where user_id = account
  ) then raise sqlstate '42501'; end if;

  update public.organify_cloud_settings as s set
    project_mb = coalesce(organify_cloud_configure.project_mb, s.project_mb),
    project_hard = true,
    account_mb = organify_cloud_configure.account_mb,
    region = nullif(trim(organify_cloud_configure.region), '')
  where s.singleton is true;
  if not found then raise sqlstate 'P0002' using message = 'organify_cloud_settings_missing'; end if;
end;
$$;

create or replace function public.organify_cloud_defaults(
  expected_user uuid, project_mb integer, project_hard boolean,
  account_mb integer, account_hard boolean, region text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The legacy project_hard argument cannot disable the global limit.
  perform public.organify_cloud_configure(expected_user, project_mb, account_mb, region);
  update public.organify_cloud_settings as s set
    account_hard = s.account_mb is not null and organify_cloud_defaults.account_hard
  where s.singleton is true;
end;
$$;

-- === 202612130005_cloud_breakdown.sql ===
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

-- === 202612130006_cloud_compaction.sql ===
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

-- === 202612130007_device_purge.sql ===
-- Requires cloud_compaction. Enrolling a scope is an explicit owner action.
alter table public.organify_workspace_changes add column created_at timestamptz not null default now();

create table public.organify_retention (
  scope text primary key,
  days integer not null default 7 check (days in (0,7,15,30)),
  enabled boolean not null default false,
  guarded boolean not null default false,
  generation integer not null default 0
);
create table public.organify_devices (
  scope text references public.organify_retention on delete cascade,
  device text not null,
  account uuid,
  membership_id uuid references public.organify_workspace_members on delete cascade,
  label text,
  seen timestamptz,
  confirmed bigint,
  generation integer,
  revoked boolean not null default false,
  primary key(scope,device)
);
create table public.organify_purge_receipts (
  scope text references public.organify_retention on delete cascade,
  generation integer,
  receipt jsonb not null,
  primary key(scope,generation)
);
alter table public.organify_retention enable row level security;
alter table public.organify_devices enable row level security;
alter table public.organify_purge_receipts enable row level security;
revoke all on public.organify_retention,public.organify_devices,public.organify_purge_receipts from public,anon,authenticated;

-- Lock in the same order as workspace push, including membership changes.
create function public.organify_lock_history(expected_user uuid, space uuid, membership uuid, owner_only boolean)
returns text language plpgsql security definer set search_path='' as $$
declare owner uuid := auth.uid(); k text;
begin
  if owner is null or owner is distinct from expected_user then raise sqlstate '42501'; end if;
  if space is not null then
    perform pg_advisory_xact_lock(hashtextextended('workspace:'||space::text,0));
    select w.owner_id into owner from public.organify_workspaces w join public.organify_workspace_members m on m.workspace_id=w.id
      where w.id=space and m.id=membership and m.user_id=auth.uid();
    if owner is null or (owner_only and owner<>auth.uid()) then raise sqlstate '42501'; end if;
    k := 'workspace:'||space;
  else
    if membership is not null then raise sqlstate '42501'; end if;
    k := 'personal:'||owner;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
  insert into public.organify_retention(scope) values(k) on conflict do nothing;
  return k;
end;
$$;

create function public.organify_device_sync(expected_user uuid, space uuid, membership uuid, device_key text,
  device_label text, local_generation integer, applied text, clean boolean, relink boolean default false,
  downloaded bigint[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; g integer; d public.organify_devices; receipts jsonb; actual bigint[];
begin
  k := public.organify_lock_history(expected_user,space,membership,false);
  select generation into g from public.organify_retention where scope=k;
  if length(device_key) not between 1 and 128 or local_generation is null or local_generation not between 0 and g
    then raise sqlstate '22023'; end if;
  select * into d from public.organify_devices where scope=k and device=device_key;
  if d.account is not null and d.account<>auth.uid() then raise sqlstate '42501'; end if;
  -- A partial replay must never replace a local database, even if a concurrent
  -- compaction changed a page while this device was rebuilding.
  if downloaded is not null then
    if space is null then
      select array_agg(seq order by seq) into actual from public.changes where user_id=auth.uid() and not compacted;
    else
      select array_agg(seq order by seq) into actual from public.organify_workspace_changes where workspace_id=space and not compacted;
    end if;
    if coalesce(actual,'{}'::bigint[]) is distinct from downloaded then raise sqlstate 'PT409'; end if;
  end if;
  if local_generation<g then
    select jsonb_agg(r.receipt order by r.generation) into receipts from public.organify_purge_receipts r
      where r.scope=k and r.generation>local_generation;
  end if;
  if d.revoked and not relink then return jsonb_build_object('revoked',true,'generation',g,'receipts',receipts); end if;
  if relink and (not coalesce(d.revoked,false) or local_generation<>g)
    then raise sqlstate 'PT409'; end if;
  insert into public.organify_devices(scope,device,account,membership_id,label,seen,confirmed,generation)
  values(k,device_key,auth.uid(),membership,left(device_label,64),now(),
    case when clean and local_generation=g then applied::bigint end, local_generation)
  on conflict (scope,device) do update set account=excluded.account,membership_id=excluded.membership_id,
    label=excluded.label,seen=now(),confirmed=excluded.confirmed,generation=excluded.generation,revoked=false;
  return jsonb_build_object('generation',g,'receipts',receipts,'revoked',false);
end;
$$;

create function public.organify_guard_push(k text)
returns void language plpgsql set search_path='' as $$
declare h jsonb := nullif(current_setting('request.headers',true),'')::jsonb;
begin
  if exists(select 1 from public.organify_retention where scope=k and guarded) then
    if h->>'x-organify-device' is null then raise sqlstate 'PT426' using message='Update Organify'; end if;
    if not exists (select 1 from public.organify_devices d join public.organify_retention r using(scope)
      where d.scope=k and d.device=h->>'x-organify-device' and d.account=auth.uid() and not d.revoked
        and d.generation=r.generation and r.generation::text=h->>'x-organify-generation')
    then raise sqlstate 'PT409' using message='organify_rebuild_required'; end if;
    update public.organify_devices set confirmed=null where scope=k and device=h->>'x-organify-device';
  end if;
end;
$$;

-- Retain the quota checks and idempotence of the existing upload functions.
alter function public.organify_push(jsonb,uuid) rename to organify_personal_insert;
alter function public.organify_workspace_push(uuid,uuid,jsonb) rename to organify_workspace_insert;
create function public.organify_push(batch jsonb, expected_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.organify_guard_push(public.organify_lock_history(expected_user,null,null,false));
  perform public.organify_personal_insert(batch,expected_user);
end;
$$;
create function public.organify_workspace_push(space uuid, membership uuid, batch jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if space is null then raise sqlstate '42501'; end if;
  perform public.organify_guard_push(public.organify_lock_history(auth.uid(),space,membership,false));
  perform public.organify_workspace_insert(space,membership,batch);
end;
$$;

create function public.organify_device_panel(expected_user uuid, space uuid, membership uuid,
  keep_days integer default null, activate boolean default null, unlink text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; r public.organify_retention; head bigint; young bigint; devices jsonb; ready boolean; owner boolean;
begin
  k := public.organify_lock_history(expected_user,space,membership,false);
  owner := space is null or exists(select 1 from public.organify_workspaces where id=space and owner_id=auth.uid());
  if keep_days is not null or activate is not null or unlink is not null then
    if not owner then raise sqlstate '42501'; end if;
    if coalesce(activate,false) or unlink is not null then
      -- Writers from before enrolment count as pending until identified or explicitly unlinked.
      if space is null then
        insert into public.organify_devices(scope,device,account)
          select distinct k,device_id,auth.uid() from public.changes where user_id=auth.uid() on conflict do nothing;
      else
        insert into public.organify_devices(scope,device)
          select distinct k,device_id from public.organify_workspace_changes where workspace_id=space on conflict do nothing;
      end if;
    end if;
    update public.organify_retention set enabled=coalesce(activate,enabled),days=coalesce(keep_days,days),
      guarded=guarded or coalesce(activate,false) or unlink is not null where scope=k;
    if unlink is not null then
      update public.organify_devices set revoked=true,confirmed=null where scope=k and device=unlink;
      if not found then raise sqlstate '22023'; end if;
    end if;
  end if;
  select * into r from public.organify_retention where scope=k;
  if space is null then
    select coalesce(max(seq),0),min(seq) filter(where created_at>now()-make_interval(days=>r.days))
      into head,young from public.changes where user_id=auth.uid() and not compacted;
  else
    select coalesce(max(seq),0),min(seq) filter(where created_at>now()-make_interval(days=>r.days))
      into head,young from public.organify_workspace_changes where workspace_id=space and not compacted;
  end if;
  ready := owner and r.enabled
    and exists(select from public.organify_devices where scope=k and account=auth.uid() and not revoked)
    and not exists(select from public.organify_devices where scope=k and not revoked
      and (generation is distinct from r.generation or confirmed is null or confirmed<head))
    and not exists(select from public.organify_workspace_members m where m.workspace_id=space and not exists(
      select from public.organify_devices where scope=k and membership_id=m.id and not revoked));
  select coalesce(jsonb_agg(jsonb_build_object('id',device,'label',label,'seen',seen,'revoked',revoked,
    'mine',account=auth.uid(),'current',coalesce(confirmed>=head and generation=r.generation,false)) order by seen desc),'[]')
    into devices from public.organify_devices where scope=k and (owner or account=auth.uid());
  return jsonb_build_object('enabled',r.enabled,'days',r.days,'generation',r.generation,'ready',ready,
    'through',(coalesce(young-1,head))::text,'devices',devices);
end;
$$;

create function public.organify_purge(expected_user uuid, space uuid, membership uuid, observed bigint[],
  discard bigint[], receipt jsonb, expected_generation integer, keep_days integer)
returns bigint language plpgsql security definer set search_path='' as $$
declare k text; info jsonb; actual bigint[]; saved bigint; affected integer; g integer;
begin
  k := public.organify_lock_history(expected_user,space,membership,true);
  info := public.organify_device_panel(expected_user,space,membership);
  if (info->>'ready')::boolean is not true or (info->>'generation')::integer is distinct from expected_generation
    or (info->>'days')::integer is distinct from keep_days then raise sqlstate 'PT409'; end if;
  if coalesce(cardinality(discard),0)<1 or coalesce(receipt->>'ciphertext','')='' or
    coalesce(receipt->>'opId','')='' or coalesce(receipt->>'deviceId','')='' or
    exists(select from unnest(discard) n where n>(info->>'through')::bigint)
    then raise sqlstate '22023'; end if;
  -- Unlike ordinary compaction, even one appended edit invalidates this decision.
  if space is null then
    select array_agg(c.seq order by c.seq),sum(octet_length(c.ciphertext)) filter(where d.seq is not null)
      into actual,saved from public.changes c left join unnest(discard) d(seq) on c.seq=d.seq
      where c.user_id=auth.uid() and not c.compacted;
    update public.changes c set ciphertext=''::bytea,compacted=true from unnest(discard) d(seq)
      where c.user_id=auth.uid() and not c.compacted and c.seq=d.seq;
  else
    select array_agg(c.seq order by c.seq),sum(octet_length(c.ciphertext)) filter(where d.seq is not null)
      into actual,saved from public.organify_workspace_changes c left join unnest(discard) d(seq) on c.seq=d.seq
      where c.workspace_id=space and not c.compacted;
    update public.organify_workspace_changes c set ciphertext='',compacted=true from unnest(discard) d(seq)
      where c.workspace_id=space and not c.compacted and c.seq=d.seq;
  end if;
  get diagnostics affected=row_count;
  if actual is distinct from observed or affected<>cardinality(discard) then raise sqlstate 'PT409'; end if;
  update public.organify_retention set generation=generation+1 where scope=k returning generation into g;
  insert into public.organify_purge_receipts values(k,g,receipt);
  return saved;
end;
$$;

revoke all on function public.organify_lock_history(uuid,uuid,uuid,boolean),public.organify_guard_push(text),
  public.organify_personal_insert(jsonb,uuid),public.organify_workspace_insert(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.organify_push(jsonb,uuid),public.organify_workspace_push(uuid,uuid,jsonb),
  public.organify_device_sync(uuid,uuid,uuid,text,text,integer,text,boolean,boolean,bigint[]),
  public.organify_device_panel(uuid,uuid,uuid,integer,boolean,text),
  public.organify_purge(uuid,uuid,uuid,bigint[],bigint[],jsonb,integer,integer) from public,anon;
grant execute on function public.organify_push(jsonb,uuid),public.organify_workspace_push(uuid,uuid,jsonb),
  public.organify_device_sync(uuid,uuid,uuid,text,text,integer,text,boolean,boolean,bigint[]),
  public.organify_device_panel(uuid,uuid,uuid,integer,boolean,text),
  public.organify_purge(uuid,uuid,uuid,bigint[],bigint[],jsonb,integer,integer) to authenticated;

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
        'organify_devices','organify_retention','organify_purge_receipts',
        'push_subscriptions', 'push_reminders', 'push_reminders_id_seq'
      );
  end if;

  return (select jsonb_build_object(
    'compaction', true, 'purge', true,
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

-- === 202612130008_device_versions.sql ===
-- Requires 007. Keep the existing RPC signatures so upgraded clients can still
-- register while the database is being updated.
alter table public.organify_devices add column app_version text;

create function public.organify_purge_compatible(v text)
returns boolean language sql immutable set search_path='' as $$
  select case when v ~ '^(0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})([+][a-zA-Z0-9-]+([.][a-zA-Z0-9-]+)*)?$'
    then string_to_array(split_part(v,'+',1),'.')::integer[] >= array[0,23,0]
    else false end;
$$;

-- Only the client's own registration can attest a version. Never infer it from
-- an operation id, a cursor, the platform, or another device on the same account.
create function public.organify_record_version()
returns trigger language plpgsql set search_path='' as $$
declare v text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-organify-version';
begin
  new.app_version := case when v ~ '^[0-9][a-zA-Z0-9.+-]{0,63}$' then v end;
  return new;
end;
$$;
create trigger organify_version before insert or update of seen on public.organify_devices
  for each row when (new.seen is not null) execute function public.organify_record_version();

-- Include pre-registry writers before showing the activation button.
insert into public.organify_retention(scope)
  select 'personal:'||user_id from public.changes
  union select 'workspace:'||workspace_id from public.organify_workspace_changes
  on conflict do nothing;
insert into public.organify_devices(scope,device,account)
  select distinct 'personal:'||user_id,device_id,user_id from public.changes on conflict do nothing;
insert into public.organify_devices(scope,device)
  select distinct 'workspace:'||workspace_id,device_id from public.organify_workspace_changes on conflict do nothing;

-- Old writers never call device_sync. Track them in the same transaction as
-- their upload, including a downgrade on a previously registered installation.
create function public.organify_check_writer(k text, batch jsonb)
returns void language plpgsql set search_path='' as $$
declare writer text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-organify-device';
begin
  perform public.organify_guard_push(k);
  if exists(select from public.organify_devices d where d.scope=k and d.revoked
    and (d.device=writer or (writer is null and d.device in (select e->>'deviceId' from jsonb_array_elements(batch) e))))
    then raise sqlstate 'PT409' using message='organify_rebuild_required'; end if;
  if writer is null or not exists(select from public.organify_devices
      where scope=k and device=writer and account=auth.uid() and not revoked) then
    insert into public.organify_devices(scope,device,account)
      select distinct k,e->>'deviceId',case when k like 'personal:%' then auth.uid() end
      from jsonb_array_elements(batch) e
      on conflict (scope,device) do update set app_version=null, confirmed=null;
  end if;
end;
$$;
revoke all on function public.organify_check_writer(text,jsonb), public.organify_record_version(),
  public.organify_purge_compatible(text) from public,anon,authenticated;

create or replace function public.organify_push(batch jsonb, expected_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.organify_check_writer(public.organify_lock_history(expected_user,null,null,false),batch);
  perform public.organify_personal_insert(batch,expected_user);
end;
$$;
create or replace function public.organify_workspace_push(space uuid, membership uuid, batch jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if space is null then raise sqlstate '42501'; end if;
  perform public.organify_check_writer(public.organify_lock_history(auth.uid(),space,membership,false),batch);
  perform public.organify_workspace_insert(space,membership,batch);
end;
$$;

create or replace function public.organify_device_panel(expected_user uuid, space uuid, membership uuid,
  keep_days integer default null, activate boolean default null, unlink text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; r public.organify_retention; head bigint; young bigint; devices jsonb;
  ready boolean; owner boolean; compatible boolean; missing_members integer;
begin
  k := public.organify_lock_history(expected_user,space,membership,false);
  owner := space is null or exists(select 1 from public.organify_workspaces where id=space and owner_id=auth.uid());
  if keep_days is not null or activate is not null or unlink is not null then
    if not owner then raise sqlstate '42501'; end if;
    if unlink is not null then
      if activate is true then raise sqlstate '22023'; end if;
      update public.organify_devices set revoked=true,confirmed=null where scope=k and device=unlink;
      if not found then raise sqlstate '22023'; end if;
    end if;
  end if;

  -- Same locks as registration, uploads and membership changes. Recheck even
  -- when a purge was already enabled before the version column existed.
  select count(*) into missing_members from public.organify_workspace_members m
    where m.workspace_id=space and not exists(select from public.organify_devices
      where scope=k and membership_id=m.id and not revoked);
  compatible := owner and missing_members=0
    and exists(select from public.organify_devices where scope=k and account=auth.uid() and not revoked)
    and not exists(select from public.organify_devices where scope=k and not revoked
      and not public.organify_purge_compatible(app_version));
  if activate is true and not compatible then
    raise sqlstate 'PT409' using message='organify_incompatible_devices';
  end if;
  if keep_days is not null or activate is not null then
    update public.organify_retention set enabled=coalesce(activate,enabled),days=coalesce(keep_days,days),
      guarded=guarded or coalesce(activate,false) where scope=k;
  end if;
  select * into r from public.organify_retention where scope=k;
  if space is null then
    select coalesce(max(seq),0),min(seq) filter(where created_at>now()-make_interval(days=>r.days))
      into head,young from public.changes where user_id=auth.uid() and not compacted;
  else
    select coalesce(max(seq),0),min(seq) filter(where created_at>now()-make_interval(days=>r.days))
      into head,young from public.organify_workspace_changes where workspace_id=space and not compacted;
  end if;
  ready := compatible and r.enabled
    and not exists(select from public.organify_devices where scope=k and not revoked
      and (generation is distinct from r.generation or confirmed is null or confirmed<head));
  select coalesce(jsonb_agg(jsonb_build_object('id',device,'label',label,'seen',seen,'revoked',revoked,
    'version',app_version,'compatible',public.organify_purge_compatible(app_version),
    'mine',account=auth.uid(),'current',coalesce(confirmed>=head and generation=r.generation,false)) order by seen desc),'[]')
    into devices from public.organify_devices where scope=k and (owner or account=auth.uid());
  return jsonb_build_object('enabled',r.enabled,'days',r.days,'generation',r.generation,'ready',ready,
    'compatible',compatible,'missingMembers',case when owner then missing_members end,
    'through',(coalesce(young-1,head))::text,'devices',devices);
end;
$$;

-- === 202612160001_task_move.sql ===
-- Requires 202612130008. One commit across two encrypted histories. No task
-- identifiers, project names or plaintext are needed for the compare-and-swap.
create function public.organify_move_task(expected_user uuid, source jsonb, destination jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  side jsonb;
  ws uuid;
  member_id uuid;
  scope_key text;
  owner_id uuid;
  head bigint;
  changeset jsonb;
  chunk jsonb;
  source_space uuid := (source->>'space')::uuid;
  target_space uuid := (destination->>'space')::uuid;
begin
  if auth.uid() is null or auth.uid() is distinct from expected_user then raise sqlstate '42501'; end if;
  perform public.organify_check_sync_protocol();
  if source_space is not distinct from target_space
     or jsonb_array_length(source->'batch') is distinct from 1 then raise sqlstate '22023'; end if;

  -- Same ordering as normal uploads and membership changes. Concurrent moves
  -- in opposite directions lock workspaces first, then owners, in UUID order.
  for ws in select distinct id from unnest(array[source_space,target_space]) u(id)
    where id is not null order by id loop
    perform pg_advisory_xact_lock(hashtextextended('workspace:'||ws::text,0));
  end loop;
  for owner_id in
    select w.owner_id from public.organify_workspaces w
      join public.organify_workspace_members m on m.workspace_id=w.id
      where w.id in (source_space,target_space) and m.user_id=expected_user
    union select expected_user where source_space is null or target_space is null
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
  end loop;

  foreach side in array array[destination,source] loop
    ws := (side->>'space')::uuid;
    member_id := (side->>'membership')::uuid;
    scope_key := public.organify_lock_history(expected_user,ws,member_id,false);
    changeset := side->'batch';
    if jsonb_typeof(changeset) is distinct from 'array' or jsonb_array_length(changeset)=0
       or exists(select from jsonb_array_elements(changeset) e
         where e->>'deviceId' is distinct from side->>'device' or coalesce(e->>'ciphertext','')='')
       or (select count(distinct (e->>'opId')::uuid) from jsonb_array_elements(changeset) e)
          <> jsonb_array_length(changeset) then raise sqlstate '22023'; end if;

    -- Require a current, registered writer even before retention is enabled.
    update public.organify_devices d set confirmed=null
      from public.organify_retention r
      where d.scope=scope_key and r.scope=scope_key and d.device=side->>'device'
        and d.account=expected_user and d.membership_id is not distinct from member_id
        and not d.revoked and d.generation=r.generation and r.generation=(side->>'generation')::integer;
    if not found then raise sqlstate 'PT409' using message='organify_rebuild_required'; end if;

    if ws is null then
      select coalesce(max(c.seq),0) into head from public.changes c
        where c.user_id=expected_user and not c.compacted;
      if exists(select from jsonb_array_elements(changeset) e join public.changes c
         on c.user_id=expected_user and c.op_id=(e->>'opId')::uuid) then raise sqlstate 'PT409'; end if;
    else
      select coalesce(max(c.seq),0) into head from public.organify_workspace_changes c
        where c.workspace_id=ws and not c.compacted;
      if exists(select from jsonb_array_elements(changeset) e join public.organify_workspace_changes c
         on c.workspace_id=ws and c.op_id=(e->>'opId')::uuid) then raise sqlstate 'PT409'; end if;
    end if;
    -- Compaction can lower the last live sequence. A new append always has a
    -- higher sequence than any cursor issued previously in this generation.
    if coalesce((side->>'cursor')::bigint,-1)<head then
      raise sqlstate 'PT409' using message='organify_move_changed';
    end if;
    for chunk in select jsonb_agg(entry order by n)
      from jsonb_array_elements(changeset) with ordinality as x(entry,n)
      group by (n-1)/100 order by (n-1)/100
    loop
      if ws is null then perform public.organify_personal_insert(chunk,expected_user);
      else perform public.organify_workspace_insert(ws,member_id,chunk); end if;
    end loop;
  end loop;
end;
$$;
revoke all on function public.organify_move_task(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.organify_move_task(uuid,jsonb,jsonb) to authenticated;
