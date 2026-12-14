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
