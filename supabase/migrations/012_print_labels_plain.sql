alter table public.labels add column if not exists payload text;
alter table public.labels add column if not exists mode text not null default 'Normal';
alter table public.labels add column if not exists station_code text;
alter table public.labels add column if not exists batch_id uuid;
alter table public.labels add column if not exists print_status text not null default 'created';
alter table public.labels add column if not exists error_message text;
alter table public.labels add column if not exists printed_at timestamptz;
alter table public.labels add column if not exists printer_name text;
alter table public.labels add column if not exists month_label text;
alter table public.labels add column if not exists from_loc text;
alter table public.labels add column if not exists to_loc text;

create index if not exists idx_labels_batch_id on public.labels (batch_id);
create index if not exists idx_labels_station_code on public.labels (station_code);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'labels_mode_check' and conrelid = 'public.labels'::regclass
  ) then
    alter table public.labels add constraint labels_mode_check check (mode in ('Normal', 'RE'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'labels_print_status_check' and conrelid = 'public.labels'::regclass
  ) then
    alter table public.labels add constraint labels_print_status_check
      check (print_status in ('created', 'sent', 'failed', 'cancelled'));
  end if;
end $$;

create or replace function public.create_print_labels(
  p_station_code text,
  p_items jsonb
)
returns setof public.labels
language plpgsql security definer set search_path = public as $$
declare
  v_station_code text;
  v_batch_id uuid := gen_random_uuid();
  v_item jsonb;
  v_part text;
  v_qty integer;
  v_mode text;
  v_unique_code text;
  v_payload text;
  v_source_unique text;
  v_parent_id uuid;
  v_label public.labels;
begin
  if not public.is_approved() then
    raise exception 'Akses ditolak: akun belum disetujui';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Daftar label tidak valid';
  end if;

  v_station_code := upper(regexp_replace(coalesce(p_station_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_station_code = '' then
    raise exception 'Kode station wajib diisi';
  end if;
  v_station_code := right(lpad(v_station_code, 6, '0'), 6);

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_part := upper(trim(coalesce(v_item->>'part', '')));
    v_qty := (v_item->>'qty')::integer;
    v_unique_code := trim(coalesce(v_item->>'unique_code', ''));
    v_payload := trim(coalesce(v_item->>'payload', ''));
    v_mode := case when upper(coalesce(v_item->>'mode', 'Normal')) = 'RE' then 'RE' else 'Normal' end;
    v_source_unique := nullif(trim(coalesce(v_item->>'source_unique', '')), '');

    if not exists (select 1 from public.parts_master pm where pm.part = v_part) then
      raise exception 'Part % tidak ada di parts_master', v_part;
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Qty label harus lebih dari nol';
    end if;
    if v_unique_code = '' or v_unique_code like '% %' or v_unique_code like '%.%' then
      raise exception 'Unique label tidak valid: %', v_unique_code;
    end if;
    if v_payload <> v_part || '.' || v_qty::text || '.' || v_unique_code then
      raise exception 'Payload label tidak sesuai PART.QTY.UNIQUE';
    end if;

    v_parent_id := null;
    if v_mode = 'RE' then
      if v_source_unique is null then
        raise exception 'Mode RE memerlukan Unique induk';
      end if;
      select id into v_parent_id
      from public.labels
      where unique_code = v_source_unique
      limit 1;
      if v_parent_id is null then
        raise exception 'Label induk dengan Unique % tidak ditemukan', v_source_unique;
      end if;
    end if;

    insert into public.labels (
      unique_code, part, qty, md_date, print_type, recreated_from, created_by,
      payload, mode, station_code, batch_id, print_status, month_label, from_loc, to_loc
    )
    values (
      v_unique_code, v_part, v_qty, null, 'thermal', v_parent_id, public.current_user_id(),
      v_payload, v_mode, v_station_code, v_batch_id, 'created',
      nullif(trim(coalesce(v_item->>'month_label', '')), ''),
      nullif(trim(coalesce(v_item->>'from_loc', '')), ''),
      nullif(trim(coalesce(v_item->>'to_loc', '')), '')
    )
    returning * into v_label;

    return next v_label;

    if v_mode = 'RE' then
      insert into public.log_entry (event_type, week_ending, payload, occurred_at, created_by)
      values (
        'RE',
        public.current_week_ending(),
        jsonb_build_object(
          'part', v_part,
          'qty', v_qty,
          'unique_code', v_unique_code,
          'source_unique_code', v_source_unique,
          'station_code', v_station_code,
          'batch_id', v_batch_id
        ),
        now(),
        public.current_user_id()
      );
    end if;
  end loop;
end;
$$;

create or replace function public.update_print_label_status(
  p_batch_id uuid,
  p_printer_name text,
  p_failed_unique_codes text[] default array[]::text[]
)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then
    raise exception 'Akses ditolak: akun belum disetujui';
  end if;

  update public.labels
     set print_status = case
           when unique_code = any(coalesce(p_failed_unique_codes, array[]::text[])) then 'failed'
           else 'sent'
         end,
         error_message = case
           when unique_code = any(coalesce(p_failed_unique_codes, array[]::text[])) then 'Gagal dikirim ke printer'
           else null
         end,
         printed_at = case
           when unique_code = any(coalesce(p_failed_unique_codes, array[]::text[])) then null
           else now()
         end,
         printer_name = p_printer_name
   where batch_id = p_batch_id;
end;
$$;

revoke all on function public.create_print_labels(text, jsonb) from anon, public;
revoke all on function public.update_print_label_status(uuid, text, text[]) from anon, public;

grant execute on function public.create_print_labels(text, jsonb) to authenticated;
grant execute on function public.update_print_label_status(uuid, text, text[]) to authenticated;
