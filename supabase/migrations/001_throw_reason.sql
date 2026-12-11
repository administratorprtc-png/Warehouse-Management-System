-- ============================================================
-- Migration: 001_throw_reason.sql
-- Adds a THROW reason per throw session and persists it on the
-- item row so the Log page can show "THROW: <reason>".
-- Safe to run on an existing database (idempotent).
-- ============================================================

alter table public.items
  add column if not exists throw_reason text;

create or replace function public.mark_item_throw(
  p_item_id uuid,
  p_note text default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_item public.items%rowtype;
  v_trx_id uuid;
  v_user_nik text;
  v_user_name text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can perform THROW';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

  select * into v_item
  from public.items
  where id = p_item_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Item not found';
  end if;

  if upper(coalesce(v_item.keterangan, '')) in ('OUT', 'THROW') then
    raise exception 'Item already has OUT or THROW status';
  end if;

  insert into public.parts_master (part, description)
  values (v_item.item_name, 'na')
  on conflict (part) do nothing;

  update public.items
     set keterangan = 'THROW',
         throw_reason = nullif(trim(coalesce(p_note, '')), ''),
         user_nik = coalesce(v_user_nik, user_nik),
         user_name = coalesce(v_user_name, user_name),
         updated_at = now()
   where id = v_item.id;

  insert into public.trx_current (
    part, qty, unique_code, locator, mode, occurred_at, created_by
  )
  values (
    v_item.item_name, v_item.qty, v_item.unique_id, 'THROW', 'THROW', now(), auth.uid()
  )
  returning id into v_trx_id;

  insert into public.log_entry (
    event_type, ref_trx_id, week_ending, payload, occurred_at, created_by
  )
  values (
    'THROW',
    v_trx_id,
    public.current_week_ending(),
    jsonb_build_object(
      'part', v_item.item_name,
      'qty', v_item.qty,
      'unique_code', v_item.unique_id,
      'locator', 'THROW',
      'note', p_note,
      'user_nik', v_user_nik,
      'user_name', v_user_name
    ),
    now(),
    auth.uid()
  );

  return v_trx_id;
end;
$$;

revoke all on function public.mark_item_throw(uuid, text) from anon, public;
grant execute on function public.mark_item_throw(uuid, text) to authenticated;
