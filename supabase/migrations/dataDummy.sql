begin;

select setseed(0.42);

delete from public.output_archive;
delete from public.log_archive;
delete from public.log_entry;
delete from public.out_prepare;
delete from public.throw_allocation;
delete from public.outbound_transactions;
delete from public.item_relocations;
delete from public.scan_pending;
delete from public.trx_current;
delete from public.labels;
delete from public.inventory_lot;
delete from public.items;
delete from public.parts_master;
delete from public.locators;

alter table public.items disable trigger items_attribution;

do $$
declare
  v_codes text[] := array[
    'J2-L1-P1', 'J4-L1-P1', 'B7-L1-P1', 'C4-L1-P1', 'D3-L1-P1',
    'E1-L1-P1', 'F1-L1-P2', 'H3-L1-P1', 'I7-L1-P2', 'A4-L2-P2'
  ];
  v_parts text[] := array[
    'HCW15-JA10', 'HFV90-4399T', 'HBV03-RA10', 'HCN92-4B10',
    'HCK68-4B10', 'BRG11024', 'HGR09-MA10', 'GJL61-RA10'
  ];
  v_descriptions text[] := array[
    'Housing Compressor JA10', 'Valve Housing 4399T', 'Valve Body RA10',
    'Connector Nut 4B10', 'Collar Kit 4B10', 'Bearing Set 11024',
    'Gear Ring MA10', 'Joint Lever RA10'
  ];
  v_niks text[] := array['MG1001', 'MG1002', 'MG1003', 'MG1004'];
  v_names text[] := array['Andi Susanto', 'Gita Lestari', 'Rizky Pratama', 'Citra Dewi'];
  v_loc_idx integer;
  v_part_idx integer;
  v_user_idx integer;
  v_loc_code text;
  v_loc_id uuid;
  v_part text;
  v_user_nik text;
  v_user_name text;
  v_unique text;
  v_keterangan text;
  v_event text;
  v_trx_locator text;
  v_trx_id uuid;
  v_ts timestamptz;
  v_qty integer;
  v_is_manual boolean;
  v_md_date date;
begin
  for i in 1..array_length(v_codes, 1) loop
    insert into public.locators (code, description)
    values (v_codes[i], 'Demo ' || v_codes[i]);
  end loop;

  for i in 1..array_length(v_parts, 1) loop
    insert into public.parts_master (part, description, qty, include)
    values (v_parts[i], v_descriptions[i], 500, true);
  end loop;

  for i in 1..120 loop
    v_loc_idx := ((i - 1) % array_length(v_codes, 1)) + 1;
    v_part_idx := 1 + floor(random() * array_length(v_parts, 1))::integer;
    v_user_idx := 1 + floor(random() * array_length(v_niks, 1))::integer;
    v_loc_code := v_codes[v_loc_idx];
    v_part := v_parts[v_part_idx];
    v_user_nik := v_niks[v_user_idx];
    v_user_name := v_names[v_user_idx];
    v_unique := 'DEMO-' || lpad(i::text, 4, '0');
    v_qty := 100 + floor(random() * 900)::integer;
    v_is_manual := i % 6 = 0;
    v_md_date := case
      when v_is_manual then current_date + (7 + floor(random() * 84)::integer)
      else null
    end;

    if i % 4 = 0 then
      v_ts := now()
        - ((7 + floor(random() * 14)::integer)::text || ' days')::interval
        - ((floor(random() * 8)::integer)::text || ' hours')::interval;
    else
      v_ts := now()
        - ((floor(random() * 2)::integer)::text || ' days')::interval
        - ((floor(random() * 10)::integer)::text || ' hours')::interval;
    end if;

    if i % 17 = 0 then
      v_keterangan := 'OUT';
      v_event := 'OUT';
      v_trx_locator := 'OUT';
    elsif i % 23 = 0 then
      v_keterangan := 'THROW';
      v_event := 'THROW';
      v_trx_locator := 'THROW';
    else
      v_keterangan := null;
      v_event := 'IN';
      v_trx_locator := v_loc_code;
    end if;

    select id into v_loc_id
    from public.locators
    where code = v_loc_code
    limit 1;

    insert into public.items (
      locator_id, item_name, qty, unique_id, is_manual, md_date,
      user_nik, user_name, keterangan, status, created_at, updated_at
    )
    values (
      v_loc_id,
      v_part,
      v_qty,
      case when v_is_manual then null else v_unique end,
      v_is_manual,
      v_md_date,
      v_user_nik,
      v_user_name,
      v_keterangan,
      case when v_keterangan = 'OUT' then 'dispatched' else 'in_storage' end,
      v_ts,
      v_ts
    );

    insert into public.trx_current (
      part, qty, unique_code, locator, mode, occurred_at, created_at
    )
    values (
      v_part, v_qty, v_unique, v_trx_locator, null, v_ts, v_ts
    )
    returning id into v_trx_id;

    insert into public.log_entry (
      event_type, ref_trx_id, week_ending, payload, occurred_at
    )
    values (
      v_event,
      v_trx_id,
      date_trunc('week', v_ts::date)::date + 5,
      jsonb_build_object(
        'part', v_part,
        'qty', v_qty,
        'unique_code', v_unique,
        'locator', v_trx_locator,
        'user_nik', v_user_nik,
        'user_name', v_user_name,
        'keterangan', coalesce(v_keterangan, '')
      ),
      v_ts
    );
  end loop;
end $$;

alter table public.items enable trigger items_attribution;

commit;
