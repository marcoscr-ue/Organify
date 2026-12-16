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
