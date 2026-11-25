-- ============================================================
-- Migration: 007_scan_move_and_keterangan.sql
-- Adds items.keterangan, atomic scan_item RPC (insert or MOVE),
-- and updates dispatch_item / relocate_item to maintain keterangan.
-- ============================================================

-- ─── 1. Kolom keterangan pada tabel items ───────────────────
alter table public.items
  add column if not exists keterangan text;

-- ─── 2. RPC: scan_item (Insert baru atau MOVE antar lokator) ─
create or replace function public.scan_item(
  p_locator_id uuid,
  p_item_name text,
  p_qty integer,
  p_unique_id text,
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
  v_old_code   text;
  v_move_note  text;
  v_user_nik   text;
  v_user_name  text;
begin
  if not public.is_approved() then
    raise exception 'Akses ditolak: akun belum disetujui';
  end if;

  -- Lock lokator tujuan terlebih dahulu
  select * into v_to_locator
  from public.locators
  where id = p_locator_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Lokator tujuan tidak ditemukan atau tidak aktif';
  end if;

  begin
    insert into public.items (
      locator_id, item_name, qty, unique_id, is_manual, md_date, keterangan
    ) values (
      p_locator_id, p_item_name, p_qty, p_unique_id, false, p_md_date, null
    )
    returning * into v_result;

    return v_result;
  exception when unique_violation then
    -- Lock baris lama yang aktif dengan unique_id yang sama
    select * into v_existing
    from public.items
    where unique_id = p_unique_id
      and deleted_at is null
    for update;

    if not found or v_existing.status <> 'in_storage' or v_existing.qty <= 0 then
      raise exception 'Item dengan unique_id ini sudah tidak tersedia untuk dipindahkan'
        using errcode = '23505';
    end if;

    -- Jika lokator sama: lempar duplicate 23505 seperti sebelumnya
    if v_existing.locator_id = p_locator_id then
      raise exception 'Item sudah ada di lokator ini'
        using errcode = '23505';
    end if;

    -- Jika lokator beda: MOVE (update locator_id + keterangan, unique/qty/part tidak diubah)
    select l.code into v_old_code
    from public.locators l
    where l.id = v_existing.locator_id;

    v_move_note := 'MOVE dari ' || coalesce(v_old_code, '-') || ' ke ' || v_to_locator.code;

    select p.nik, p.name into v_user_nik, v_user_name
    from public.profiles p
    where p.id = auth.uid();

    if v_user_nik is null then
      raise exception 'Profil pengguna tidak ditemukan';
    end if;

    update public.items
    set locator_id = p_locator_id,
        keterangan = v_move_note,
        updated_at = now()
    where id = v_existing.id
    returning * into v_result;

    insert into public.item_relocations (
      item_id, from_locator_id, to_locator_id,
      item_name, unique_id, qty,
      user_nik, user_name, note
    ) values (
      v_existing.id, v_existing.locator_id, p_locator_id,
      v_existing.item_name, v_existing.unique_id, v_existing.qty,
      v_user_nik, v_user_name, v_move_note
    );

    return v_result;
  end;
end;
$$;

revoke all on function public.scan_item(uuid, text, integer, text, date) from anon, public;
grant execute on function public.scan_item(uuid, text, integer, text, date) to authenticated;

-- ─── 3. RPC: dispatch_item menimpa keterangan = 'OUT' ────────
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
begin
  if not public.is_approved() then
    raise exception 'Akses ditolak: akun belum disetujui';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

  select * into v_item
  from public.items
  where id = p_item_id and deleted_at is null and status = 'in_storage'
  for update;

  if not found then
    raise exception 'Item tidak ditemukan atau sudah keluar dari lokator';
  end if;

  if p_qty <= 0 or p_qty > v_item.qty then
    raise exception 'Jumlah kuantitas pengeluaran tidak valid (tersedia: %)', v_item.qty;
  end if;

  v_is_expired := (public.get_item_md_date(v_item.item_name, v_item.md_date) <= current_date);

  -- Catat transaksi outbound
  insert into public.outbound_transactions (
    item_id, locator_id, item_name, qty, unique_id, md_date, is_expired,
    order_number, destination, note, user_nik, user_name
  ) values (
    v_item.id, v_item.locator_id, v_item.item_name, p_qty, v_item.unique_id, v_item.md_date,
    v_is_expired, p_order_number, p_destination, p_note, v_user_nik, v_user_name
  );

  -- Update stok item + menimpa keterangan = 'OUT'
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

-- ─── 4. RPC: relocate_item menimpa keterangan dengan teks MOVE ─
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
  v_from_code text;
  v_move_note text;
  v_user_nik text;
  v_user_name text;
begin
  if not public.is_approved() then
    raise exception 'Akses ditolak: akun belum disetujui';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

  select * into v_to_locator
  from public.locators
  where id = p_to_locator_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Lokator tujuan tidak ditemukan atau tidak aktif';
  end if;

  select * into v_item
  from public.items
  where id = p_item_id and deleted_at is null and status = 'in_storage'
  for update;

  if not found then
    raise exception 'Item asal tidak ditemukan atau tidak aktif';
  end if;

  if v_item.locator_id = p_to_locator_id then
    raise exception 'Lokator tujuan sama dengan lokator asal';
  end if;

  if p_qty <= 0 or p_qty > v_item.qty then
    raise exception 'Kuantitas perpindahan tidak valid (tersedia: %)', v_item.qty;
  end if;

  select l.code into v_from_code
  from public.locators l
  where l.id = v_item.locator_id;

  v_move_note := 'MOVE dari ' || coalesce(v_from_code, '-') || ' ke ' || v_to_locator.code;

  -- Catat log relokasi
  insert into public.item_relocations (
    item_id, from_locator_id, to_locator_id, item_name, unique_id, qty,
    user_nik, user_name, note
  ) values (
    v_item.id, v_item.locator_id, p_to_locator_id, v_item.item_name, v_item.unique_id,
    p_qty, v_user_nik, v_user_name, coalesce(nullif(trim(p_note), ''), v_move_note)
  );

  -- Jika pindah seluruhnya: cukup update locator_id + keterangan MOVE
  if p_qty = v_item.qty then
    update public.items
    set locator_id = p_to_locator_id,
        keterangan = v_move_note,
        updated_at = now()
    where id = v_item.id;
  else
    -- Jika pindah sebagian: potong stok lama dan buat row item baru di lokator baru
    update public.items
    set qty = v_item.qty - p_qty,
        updated_at = now()
    where id = v_item.id;

    insert into public.items (
      locator_id, item_name, qty, unique_id, is_manual, md_date,
      user_nik, user_name, status, keterangan
    ) values (
      p_to_locator_id, v_item.item_name, p_qty, null, true, v_item.md_date,
      v_user_nik, v_user_name, 'in_storage', v_move_note
    );
  end if;
end;
$$;

