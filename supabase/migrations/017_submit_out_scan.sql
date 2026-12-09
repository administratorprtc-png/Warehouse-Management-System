-- 017: Direct OUT scan submission
--
-- OUT scans no longer require the user to pick/scan a locator. The source
-- locator is resolved from the (globally unique) label code, and the item is
-- removed from that locator. The resolved locator is written to log_entry so
-- the admin Log page still shows where the item came from.
--
-- The same unique code can only be submitted OUT once.

create or replace function public.submit_out_scan(
  p_part text,
  p_qty integer,
  p_unique text default null,
  p_locator_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_part        text := upper(trim(coalesce(p_part, '')));
  v_unique      text := upper(trim(coalesce(p_unique, '')));
  v_locator_id  uuid := p_locator_id;
  v_locator     text;
  v_user_nik    text;
  v_user_name   text;
  v_trx_id      uuid;
  v_occurred    timestamptz := now();
  v_remaining   integer;
  v_item        record;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  if v_part = '' then
    raise exception 'Invalid scanned part';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Scan quantity must be greater than zero';
  end if;

  -- Prevent the same unique label from being submitted OUT twice.
  if v_unique <> '' and exists (
    select 1
    from public.log_entry le
    where le.event_type = 'OUT'
      and upper(coalesce(le.payload ->> 'unique_code', '')) = v_unique
  ) then
    raise exception 'Unique % has already been scanned OUT', v_unique;
  end if;

  -- Resolve the source locator from the unique code. Never iterate every
  -- locator: look the unique up directly, then fall back to the scan history.
  if v_locator_id is null and v_unique <> '' then
    select i.locator_id into v_locator_id
    from public.items i
    where i.deleted_at is null
      and i.status = 'in_storage'
      and i.qty > 0
      and upper(coalesce(i.unique_id, '')) = v_unique
    order by i.updated_at desc, i.created_at desc
    limit 1;

    if v_locator_id is null then
      select l.id into v_locator_id
      from public.trx_current t
      join public.locators l
        on l.code = upper(trim(t.locator))
       and l.deleted_at is null
      where upper(coalesce(t.unique_code, '')) = v_unique
      order by t.occurred_at desc, t.created_at desc
      limit 1;
    end if;

    if v_locator_id is null then
      select l.id into v_locator_id
      from public.log_entry le
      join public.locators l
        on l.code = upper(coalesce(le.payload ->> 'locator', ''))
       and l.deleted_at is null
      where upper(coalesce(le.payload ->> 'unique_code', '')) = v_unique
      order by le.occurred_at desc, le.id desc
      limit 1;
    end if;

    if v_locator_id is null then
      raise exception 'Unique % was not found in the inventory. Cannot be saved.', v_unique;
    end if;
  end if;

  -- No unique code on the scan: fall back to the oldest stock of this part.
  if v_locator_id is null then
    select i.locator_id into v_locator_id
    from public.items i
    where i.deleted_at is null
      and i.status = 'in_storage'
      and i.qty > 0
      and i.item_name = v_part
    order by i.md_date asc nulls last, i.created_at asc
    limit 1;

    if v_locator_id is null then
      raise exception 'Part % was not found in the inventory. Cannot be saved.', v_part;
    end if;
  end if;

  select l.code into v_locator
  from public.locators l
  where l.id = v_locator_id and l.deleted_at is null;

  if v_locator is null then
    raise exception 'Source locator not found or inactive';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p
  where p.id = auth.uid();

  if v_user_nik is null then
    raise exception 'User profile not found';
  end if;

  v_remaining := p_qty;

  for v_item in
    select i.*
    from public.items i
    where i.locator_id = v_locator_id
      and i.item_name = v_part
      and i.deleted_at is null
      and i.status = 'in_storage'
      and i.qty > 0
    order by i.md_date asc nulls last, i.created_at asc
    for update
  loop
    exit when v_remaining <= 0;

    if v_remaining >= v_item.qty then
      update public.items
      set qty = 0,
          status = 'dispatched',
          dispatched_at = now(),
          dispatched_by = v_user_nik,
          dispatch_note = 'OUT',
          keterangan = 'OUT',
          updated_at = now()
      where id = v_item.id;

      v_remaining := v_remaining - v_item.qty;
    else
      update public.items
      set qty = v_item.qty - v_remaining,
          keterangan = 'OUT',
          updated_at = now()
      where id = v_item.id;

      v_remaining := 0;
    end if;
  end loop;

  if v_remaining > 0 then
    raise exception 'Insufficient stock for part % in locator % (short by %)',
      v_part, v_locator, v_remaining;
  end if;

  insert into public.trx_current (
    part, qty, unique_code, locator, mode, occurred_at, created_by
  ) values (
    v_part, p_qty, nullif(v_unique, ''), v_locator, 'OUT', v_occurred, auth.uid()
  )
  returning id into v_trx_id;

  insert into public.log_entry (
    event_type, ref_trx_id, week_ending, payload, occurred_at, created_by
  ) values (
    'OUT',
    v_trx_id,
    public.current_week_ending(),
    jsonb_build_object(
      'part', v_part,
      'qty', p_qty,
      'unique_code', nullif(v_unique, ''),
      'locator', v_locator
    ),
    v_occurred,
    auth.uid()
  );

  return v_trx_id;
end;
$$;

revoke all on function public.submit_out_scan(text, integer, text, uuid) from anon, public;
grant execute on function public.submit_out_scan(text, integer, text, uuid) to authenticated;
