create or replace function public.find_active_item_by_unique(p_unique text)
returns table (
  source text,
  item_id uuid,
  locator_id uuid,
  locator_code text,
  item_name text,
  qty integer,
  unique_code text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_unique text := upper(trim(coalesce(p_unique, '')));
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;
  if v_unique = '' then
    return;
  end if;

  return query
  select
    'items'::text,
    i.id,
    i.locator_id,
    l.code,
    i.item_name,
    i.qty,
    i.unique_id
  from public.items i
  join public.locators l on l.id = i.locator_id and l.deleted_at is null
  where i.deleted_at is null
    and i.status = 'in_storage'
    and i.qty > 0
    and upper(coalesce(i.unique_id, '')) = v_unique
  order by i.updated_at desc, i.created_at desc
  limit 1;
  if found then return; end if;

  return query
  with latest as (
    select t.part, t.qty, t.locator
    from public.trx_current t
    where upper(coalesce(t.unique_code, '')) = v_unique
    order by t.occurred_at desc, t.created_at desc
    limit 1
  ), matched as (
    select
      i.id as item_id,
      i.locator_id,
      coalesce(l.code, upper(trim(lt.locator))) as locator_code,
      coalesce(i.item_name, lt.part) as item_name,
      coalesce(i.qty, lt.qty) as qty
    from latest lt
    left join public.locators l
      on l.code = upper(trim(lt.locator)) and l.deleted_at is null
    left join public.items i
      on i.locator_id = l.id
     and i.deleted_at is null
     and i.status = 'in_storage'
     and i.qty > 0
     and upper(i.item_name) = upper(coalesce(lt.part, ''))
    order by i.updated_at desc, i.created_at desc
    limit 1
  )
  select 'trx_current'::text, m.item_id, m.locator_id, m.locator_code, m.item_name, m.qty, v_unique
  from matched m;
  if found then return; end if;

  return query
  with latest as (
    select le.payload
    from public.log_entry le
    where upper(coalesce(le.payload ->> 'unique_code', '')) = v_unique
    order by le.occurred_at desc, le.id desc
    limit 1
  ), matched as (
    select
      i.id as item_id,
      i.locator_id,
      coalesce(l.code, upper(coalesce(lt.payload ->> 'locator', ''))) as locator_code,
      coalesce(i.item_name, lt.payload ->> 'part') as item_name,
      coalesce(i.qty, (lt.payload ->> 'qty')::integer) as qty
    from latest lt
    left join public.locators l
      on l.code = upper(coalesce(lt.payload ->> 'locator', '')) and l.deleted_at is null
    left join public.items i
      on i.locator_id = l.id
     and i.deleted_at is null
     and i.status = 'in_storage'
     and i.qty > 0
     and upper(i.item_name) = upper(coalesce(lt.payload ->> 'part', ''))
    order by i.updated_at desc, i.created_at desc
    limit 1
  )
  select 'log_entry'::text, m.item_id, m.locator_id, m.locator_code, m.item_name, m.qty, v_unique
  from matched m;
end;
$$;

revoke all on function public.find_active_item_by_unique(text) from anon, public;
grant execute on function public.find_active_item_by_unique(text) to authenticated;

drop function if exists public.scan_item(uuid, text, integer, date);

create or replace function public.scan_item(
  p_locator_id uuid,
  p_item_name text,
  p_qty integer,
  p_md_date date default null,
  p_unique text default null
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
  v_unique     text := upper(trim(coalesce(p_unique, '')));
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

  if v_unique <> '' then
    perform 1 from public.find_active_item_by_unique(v_unique);
    if found then
      raise exception 'Unique code already scanned';
    end if;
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
      p_locator_id, p_item_name, p_qty, nullif(v_unique, ''), false, p_md_date, null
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
      'unique_code', nullif(v_unique, ''),
      'locator', v_to_locator.code
    ),
    now(),
    auth.uid()
  );

  return v_result;
end;
$$;

revoke all on function public.scan_item(uuid, text, integer, date, text) from anon, public;
grant execute on function public.scan_item(uuid, text, integer, date, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
    ) then
      alter publication supabase_realtime add table public.items;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'log_entry'
    ) then
      alter publication supabase_realtime add table public.log_entry;
    end if;
  end if;
end $$;
