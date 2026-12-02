-- ============================================================
-- Migration: 013_monitoring_manage_locator.sql (plain PostgreSQL)
-- - Default locator capacity 10,000
-- - Admin RPC to set locator capacity
-- - IN / MOVE / OUT event logging into log_entry
-- - Monitoring aggregation RPC (date range + shift)
-- ============================================================

-- ─── 1. Locator capacity ────────────────────────────────────
alter table public.locators
  alter column max_capacity set default 10000;

update public.locators
   set max_capacity = 10000;

create or replace function public.set_locator_capacity(
  p_locator_id uuid,
  p_max_capacity integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can set locator capacity';
  end if;

  if p_max_capacity is null or p_max_capacity <= 0 then
    raise exception 'Capacity must be greater than zero';
  end if;

  update public.locators
     set max_capacity = p_max_capacity,
         updated_at = now()
   where id = p_locator_id
     and deleted_at is null;

  if not found then
    raise exception 'Locator not found or inactive';
  end if;
end;
$$;

revoke all on function public.set_locator_capacity(uuid, integer) from anon, public;
grant execute on function public.set_locator_capacity(uuid, integer) to authenticated;

-- ─── 2. RPC: scan_item (IN) ─────────────────────────────────
create or replace function public.scan_item(
  p_locator_id uuid,
  p_item_name text,
  p_qty integer,
  p_md_date date default null
)
returns public.items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_to_locator public.locators%ROWTYPE;
  v_existing   public.items%ROWTYPE;
  v_result     public.items%ROWTYPE;
  v_used       integer;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Scan quantity must be greater than zero';
  end if;

  select * into v_to_locator
  from public.locators
  where id = p_locator_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Target locator not found or inactive';
  end if;

  v_used := public.locator_occupancy(p_locator_id);
  if v_used + p_qty > v_to_locator.max_capacity then
    raise exception 'Target locator is at full capacity';
  end if;

  select * into v_existing
  from public.items
  where locator_id = p_locator_id
    and item_name = p_item_name
    and deleted_at is null
    and status = 'in_storage'
  for update;

  if found then
    update public.items
    set qty = v_existing.qty + p_qty,
        updated_at = now()
    where id = v_existing.id
    returning * into v_result;
  else
    insert into public.items (
      locator_id, item_name, qty, unique_id, is_manual, md_date, keterangan
    ) values (
      p_locator_id, p_item_name, p_qty, null, false, p_md_date, null
    )
    returning * into v_result;
  end if;

  insert into public.log_entry (
    event_type, week_ending, payload, occurred_at, created_by
  ) values (
    'IN',
    public.current_week_ending(),
    jsonb_build_object(
      'part', p_item_name,
      'qty', p_qty,
      'unique_code', v_result.unique_id,
      'locator', v_to_locator.code
    ),
    now(),
    public.current_user_id()
  );

  return v_result;
end;
$$;

revoke all on function public.scan_item(uuid, text, integer, date) from anon, public;
grant execute on function public.scan_item(uuid, text, integer, date) to authenticated;

-- ─── 3. RPC: create_manual_item (IN) ────────────────────────
drop function if exists public.create_manual_item(uuid, text, integer, date);

create or replace function public.create_manual_item(
  p_locator_id uuid,
  p_item_name text,
  p_qty integer,
  p_md_date date default null
)
returns public.items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_to_locator public.locators%ROWTYPE;
  v_result     public.items%ROWTYPE;
  v_used       integer;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  select * into v_to_locator
  from public.locators
  where id = p_locator_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Target locator not found or inactive';
  end if;

  v_used := public.locator_occupancy(p_locator_id);
  if v_used + p_qty > v_to_locator.max_capacity then
    raise exception 'Target locator is at full capacity';
  end if;

  insert into public.items (
    locator_id, item_name, qty, unique_id, is_manual, md_date
  ) values (
    p_locator_id, p_item_name, p_qty, null, true, p_md_date
  )
  returning * into v_result;

  insert into public.log_entry (
    event_type, week_ending, payload, occurred_at, created_by
  ) values (
    'IN',
    public.current_week_ending(),
    jsonb_build_object(
      'part', p_item_name,
      'qty', p_qty,
      'unique_code', null,
      'locator', v_to_locator.code
    ),
    now(),
    public.current_user_id()
  );

  return v_result;
end;
$$;

revoke all on function public.create_manual_item(uuid, text, integer, date) from anon, public;
grant execute on function public.create_manual_item(uuid, text, integer, date) to authenticated;

-- ─── 4. RPC: dispatch_item (OUT) ────────────────────────────
create or replace function public.dispatch_item(
  p_item_id uuid,
  p_qty integer,
  p_order_number text,
  p_destination text,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_user_nik text;
  v_user_name text;
  v_is_expired boolean;
  v_locator_code text;
  v_outbound_id uuid;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = public.current_user_id();

  select * into v_item
  from public.items
  where id = p_item_id and deleted_at is null and status = 'in_storage'
  for update;

  if not found then
    raise exception 'Item not found or already left the locator';
  end if;

  if p_qty <= 0 or p_qty > v_item.qty then
    raise exception 'Invalid outbound quantity (available: %)', v_item.qty;
  end if;

  select l.code into v_locator_code
  from public.locators l
  where l.id = v_item.locator_id;

  v_is_expired := (public.get_item_md_date(v_item.item_name, v_item.md_date) <= current_date);

  insert into public.outbound_transactions (
    item_id, locator_id, item_name, qty, unique_id, md_date, is_expired,
    order_number, destination, note, user_nik, user_name
  ) values (
    v_item.id, v_item.locator_id, v_item.item_name, p_qty, v_item.unique_id, v_item.md_date,
    v_is_expired, p_order_number, p_destination, p_note, v_user_nik, v_user_name
  )
  returning id into v_outbound_id;

  insert into public.log_entry (
    event_type, ref_outbound_id, week_ending, payload, occurred_at, created_by
  ) values (
    'OUT',
    v_outbound_id,
    public.current_week_ending(),
    jsonb_build_object(
      'part', v_item.item_name,
      'qty', p_qty,
      'unique_code', v_item.unique_id,
      'locator', v_locator_code
    ),
    now(),
    public.current_user_id()
  );

  if p_qty = v_item.qty then
    update public.items
    set qty = 0,
        status = 'dispatched',
        dispatched_at = now(),
        dispatched_by = v_user_nik,
        dispatch_note = p_note,
        keterangan = 'OUT',
        updated_at = now()
    where id = v_item.id;
  else
    update public.items
    set qty = v_item.qty - p_qty,
        keterangan = 'OUT',
        updated_at = now()
    where id = v_item.id;
  end if;
end;
$$;

revoke all on function public.dispatch_item(uuid, integer, text, text, text) from anon, public;
grant execute on function public.dispatch_item(uuid, integer, text, text, text) to authenticated;

-- ─── 5. RPC: relocate_item (MOVE) ───────────────────────────
create or replace function public.relocate_item(
  p_item_id uuid,
  p_to_locator_id uuid,
  p_qty integer,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_to_locator record;
  v_dest_item record;
  v_from_code text;
  v_move_note text;
  v_used integer;
  v_user_nik text;
  v_user_name text;
  v_relocation_id uuid;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = public.current_user_id();

  select * into v_to_locator
  from public.locators
  where id = p_to_locator_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Target locator not found or inactive';
  end if;

  select * into v_item
  from public.items
  where id = p_item_id and deleted_at is null and status = 'in_storage'
  for update;

  if not found then
    raise exception 'Source item not found or inactive';
  end if;

  if v_item.locator_id = p_to_locator_id then
    raise exception 'Target locator is the same as the source locator';
  end if;

  if p_qty <= 0 or p_qty > v_item.qty then
    raise exception 'Invalid move quantity (available: %)', v_item.qty;
  end if;

  v_used := public.locator_occupancy(p_to_locator_id);
  if v_used + p_qty > v_to_locator.max_capacity then
    raise exception 'Target locator is at full capacity';
  end if;

  select l.code into v_from_code
  from public.locators l
  where l.id = v_item.locator_id;

  v_move_note := 'Moved from ' || coalesce(v_from_code, '-') || ' to ' || v_to_locator.code;

  insert into public.item_relocations (
    item_id, from_locator_id, to_locator_id, item_name, unique_id, qty,
    user_nik, user_name, note
  ) values (
    v_item.id, v_item.locator_id, p_to_locator_id, v_item.item_name, v_item.unique_id,
    p_qty, v_user_nik, v_user_name, coalesce(nullif(trim(p_note), ''), v_move_note)
  )
  returning id into v_relocation_id;

  insert into public.log_entry (
    event_type, ref_relocation_id, week_ending, payload, occurred_at, created_by
  ) values (
    'MOVE',
    v_relocation_id,
    public.current_week_ending(),
    jsonb_build_object(
      'part', v_item.item_name,
      'qty', p_qty,
      'unique_code', v_item.unique_id,
      'locator', v_from_code,
      'to_locator', v_to_locator.code
    ),
    now(),
    public.current_user_id()
  );

  if p_qty = v_item.qty then
    update public.items
    set locator_id = p_to_locator_id,
        keterangan = v_move_note,
        updated_at = now()
    where id = v_item.id;
  else
    update public.items
    set qty = v_item.qty - p_qty,
        updated_at = now()
    where id = v_item.id;

    select * into v_dest_item
    from public.items
    where locator_id = p_to_locator_id
      and item_name = v_item.item_name
      and deleted_at is null
      and status = 'in_storage'
    for update;

    if found then
      update public.items
      set qty = v_dest_item.qty + p_qty,
          keterangan = v_move_note,
          updated_at = now()
      where id = v_dest_item.id;
    else
      insert into public.items (
        locator_id, item_name, qty, unique_id, is_manual, md_date,
        user_nik, user_name, status, keterangan
      ) values (
        p_to_locator_id, v_item.item_name, p_qty, null, v_item.is_manual, v_item.md_date,
        v_user_nik, v_user_name, 'in_storage', v_move_note
      );
    end if;
  end if;
end;
$$;

revoke all on function public.relocate_item(uuid, uuid, integer, text) from anon, public;
grant execute on function public.relocate_item(uuid, uuid, integer, text) to authenticated;

-- ─── 6. Monitoring aggregation (by date + shift) ────────────
create or replace function public.get_monitoring_events(
  p_from date,
  p_to date
)
returns table (
  operational_date date,
  shift smallint,
  event_type text,
  total_qty bigint,
  total_events bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      le.event_type,
      le.payload,
      (le.occurred_at at time zone 'Asia/Jakarta') as local_ts
    from public.log_entry le
    where public.is_approved()
      and le.event_type in ('IN', 'MOVE', 'OUT', 'OUT PREPARE', 'RE', 'THROW')
  ),
  normalized as (
    select
      case
        when extract(hour from local_ts) < 7 then local_ts::date - 1
        else local_ts::date
      end as operational_date,
      case
        when extract(hour from local_ts) >= 7 and extract(hour from local_ts) < 15 then 1
        when extract(hour from local_ts) >= 15 and extract(hour from local_ts) < 23 then 2
        else 3
      end::smallint as shift,
      case when event_type = 'OUT PREPARE' then 'OUT' else event_type end as event_type,
      coalesce((payload ->> 'qty')::bigint, 0) as qty
    from base
  )
  select
    n.operational_date,
    n.shift,
    n.event_type,
    sum(n.qty)::bigint as total_qty,
    count(*)::bigint as total_events
  from normalized n
  where n.operational_date between p_from and p_to
  group by n.operational_date, n.shift, n.event_type
  order by n.operational_date asc, n.shift asc, n.event_type asc;
$$;

revoke all on function public.get_monitoring_events(date, date) from anon, public;
grant execute on function public.get_monitoring_events(date, date) to authenticated;

