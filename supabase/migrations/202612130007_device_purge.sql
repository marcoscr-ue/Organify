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
