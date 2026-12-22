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
