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
