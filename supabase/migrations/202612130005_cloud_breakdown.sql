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
