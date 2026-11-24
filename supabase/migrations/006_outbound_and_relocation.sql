-- ============================================================
-- Migration: 006_outbound_and_relocation.sql
-- Fitur: Barang Keluar (Outbound) & Moving (Relokasi Antar Lokator)
-- ============================================================

-- ─── 1. Status & Attribution pada Tabel Items ───────────────
alter table public.items
  add column if not exists status text not null default 'in_storage'
  check (status in ('in_storage', 'dispatched', 'transferred'));

alter table public.items
  add column if not exists dispatched_at timestamptz,
  add column if not exists dispatched_by text,
  add column if not exists dispatch_note text;

create index if not exists idx_items_status on public.items (status)
  where deleted_at is null;

-- ─── 2. Tabel Outbound Transactions (Log Barang Keluar) ──────
create table if not exists public.outbound_transactions (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references public.items(id) on delete cascade,
  locator_id      uuid not null references public.locators(id) on delete cascade,
  item_name       text not null,
  qty             integer not null check (qty > 0),
  unique_id       text,
  md_date         date,
  is_expired      boolean not null default false,
  order_number    text,                     -- Nomor Surat Jalan / DO / Work Order
  destination     text,                     -- Lokasi Produksi / Konsumen / Tujuan
  note            text,
  user_nik        text not null,
  user_name       text not null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_outbound_locator_id on public.outbound_transactions (locator_id);
create index if not exists idx_outbound_user_nik on public.outbound_transactions (user_nik);
create index if not exists idx_outbound_created_at on public.outbound_transactions (created_at desc);

-- ─── 3. Tabel Item Relocations (Log Pemindahan Rak) ─────────
create table if not exists public.item_relocations (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references public.items(id) on delete cascade,
  from_locator_id uuid not null references public.locators(id) on delete cascade,
  to_locator_id   uuid not null references public.locators(id) on delete cascade,
  item_name       text not null,
  unique_id       text,
  qty             integer not null check (qty > 0),
  user_nik        text not null,
  user_name       text not null,
  note            text,
  created_at      timestamptz not null default now()
);

create index if not exists idx_relocations_item_id on public.item_relocations (item_id);
create index if not exists idx_relocations_from_loc on public.item_relocations (from_locator_id);
create index if not exists idx_relocations_to_loc on public.item_relocations (to_locator_id);
create index if not exists idx_relocations_created_at on public.item_relocations (created_at desc);

-- ─── 4. Grants & Row Level Security (RLS) ───────────────────
grant usage on schema public to anon, authenticated;

grant select, insert on public.outbound_transactions to authenticated;
grant select, insert on public.item_relocations to authenticated;

alter table public.outbound_transactions enable row level security;
alter table public.item_relocations enable row level security;

-- Policies: pengguna yang sudah di-approve bisa membaca & mencatat transaksi
create policy outbound_approved_read on public.outbound_transactions
  for select to authenticated using (public.is_approved());

create policy outbound_approved_insert on public.outbound_transactions
  for insert to authenticated with check (public.is_approved());

create policy relocations_approved_read on public.item_relocations
  for select to authenticated using (public.is_approved());

create policy relocations_approved_insert on public.item_relocations
  for insert to authenticated with check (public.is_approved());

-- ─── 5. RPC: Dispatch Item (Keluar Barang) ────────────────────
-- Mengurangi kuantitas item atau menandai 'dispatched' jika habis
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

  -- Update stok item
  if p_qty = v_item.qty then
    update public.items
    set qty = 0,
        status = 'dispatched',
        dispatched_at = now(),
        dispatched_by = v_user_nik,
        dispatch_note = p_note,
        updated_at = now()
    where id = v_item.id;
  else
    update public.items
    set qty = v_item.qty - p_qty,
        updated_at = now()
    where id = v_item.id;
  end if;
end;
$$;

-- ─── 6. RPC: Relocate Item (Pindah Lokator) ───────────────────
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
  where id = p_to_locator_id and deleted_at is null;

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

  -- Catat log relokasi
  insert into public.item_relocations (
    item_id, from_locator_id, to_locator_id, item_name, unique_id, qty,
    user_nik, user_name, note
  ) values (
    v_item.id, v_item.locator_id, p_to_locator_id, v_item.item_name, v_item.unique_id,
    p_qty, v_user_nik, v_user_name, p_note
  );

  -- Jika pindah seluruhnya: cukup update locator_id
  if p_qty = v_item.qty then
    update public.items
    set locator_id = p_to_locator_id,
        updated_at = now()
    where id = v_item.id;
  else
    -- Jika pindah sebagian (misal item manual): potong stok lama dan buat row item baru di lokator baru
    update public.items
    set qty = v_item.qty - p_qty,
        updated_at = now()
    where id = v_item.id;

    insert into public.items (
      locator_id, item_name, qty, unique_id, is_manual, md_date,
      user_nik, user_name, status
    ) values (
      p_to_locator_id, v_item.item_name, p_qty, null, true, v_item.md_date,
      v_user_nik, v_user_name, 'in_storage'
    );
  end if;
end;
$$;

revoke all on function public.dispatch_item(uuid, integer, text, text, text) from anon, public;
revoke all on function public.relocate_item(uuid, uuid, integer, text) from anon, public;
grant execute on function public.dispatch_item(uuid, integer, text, text, text) to authenticated;
grant execute on function public.relocate_item(uuid, uuid, integer, text) to authenticated;

