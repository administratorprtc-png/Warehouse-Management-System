-- 002_part_md_flag.sql
-- Adds a per-part "needs MD" flag and lets Create Labels print a display name
-- (e.g. "HCK68-4B10 1126") while still storing the base part in labels.part.
-- Idempotent: safe to re-run.

alter table public.parts_master
  add column if not exists needs_md boolean not null default false;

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
  v_print_name text;
  v_qty integer;
  v_mode text;
  v_unique_code text;
  v_payload text;
  v_label public.labels;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Invalid label list';
  end if;

  v_station_code := upper(regexp_replace(coalesce(p_station_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_station_code = '' then
    raise exception 'Station code is required';
  end if;
  v_station_code := right(lpad(v_station_code, 6, '0'), 6);

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_part := upper(trim(coalesce(v_item->>'part', '')));
    v_print_name := upper(trim(coalesce(v_item->>'print_name', v_item->>'part', '')));
    v_qty := (v_item->>'qty')::integer;
    v_unique_code := upper(trim(coalesce(v_item->>'unique_code', '')));
    v_payload := upper(trim(coalesce(v_item->>'payload', '')));
    v_mode := case when upper(coalesce(v_item->>'mode', 'Normal')) = 'RE' then 'RE' else 'Normal' end;

    if v_part = '' then
      raise exception 'Part is required';
    end if;
    if not exists (select 1 from public.parts_master pm where pm.part = v_part) then
      raise exception 'Part % does not exist in parts_master', v_part;
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Label quantity must be greater than zero';
    end if;

    if v_unique_code = '' or v_unique_code ~ '\.' or v_unique_code ~ '[[:space:]]' then
      raise exception 'Label unique code is invalid: %', v_unique_code;
    end if;
    if v_unique_code = v_part or v_unique_code = v_print_name then
      raise exception 'Label unique code must be unique per label, not the part number';
    end if;
    if v_payload <> v_print_name || '.' || v_qty::text || '.' || v_unique_code then
      raise exception 'Invalid label payload: expected PRINT_NAME.QTY.UNIQUE';
    end if;

    insert into public.labels (
      unique_code, part, qty, md_date, print_type, recreated_from, created_by,
      payload, mode, station_code, batch_id, print_status, error_message, printed_at, printer_name,
      month_label, from_loc, to_loc
    )
    values (
      v_unique_code, v_part, v_qty, null, 'thermal', null, auth.uid(),
      v_payload, v_mode, v_station_code, v_batch_id, 'created', null, null, null,
      nullif(trim(coalesce(v_item->>'month_label', '')), ''),
      nullif(trim(coalesce(v_item->>'from_loc', '')), ''),
      nullif(trim(coalesce(v_item->>'to_loc', '')), '')
    )
    returning * into v_label;

    if v_mode = 'RE' then
      insert into public.log_entry (event_type, week_ending, payload, occurred_at, created_by)
      values (
        'RE',
        public.current_week_ending(),
        jsonb_build_object(
          'part', v_part,
          'qty', v_qty,
          'unique_code', v_unique_code,
          'station_code', v_station_code,
          'batch_id', v_batch_id
        ),
        now(),
        auth.uid()
      );
    end if;

    return next v_label;
  end loop;
end;
$$;

revoke all on function public.create_print_labels(text, jsonb) from anon, public;
grant execute on function public.create_print_labels(text, jsonb) to authenticated;
