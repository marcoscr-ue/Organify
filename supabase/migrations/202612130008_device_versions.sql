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
