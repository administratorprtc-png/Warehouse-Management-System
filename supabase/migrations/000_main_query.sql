-- ============================================================
-- 000_main_query.sql
-- Warehouse Management System — Complete Database Schema
-- Plain PostgreSQL version (tanpa Supabase-specific features)
-- Jalankan sekali pada database kosong (fresh install).
--
-- Perubahan dari versi Supabase:
--   - auth.users  → public.users  (tabel auth buatan sendiri)
--   - auth.uid()  → public.current_user_id()  (baca session variable)
--   - Role anon/authenticated dibuat manual
--   - Trigger on_auth_user_created dihapus (register lewat fungsi login)
--   - Login function: public.login(email, password) → set session var
-- ============================================================


-- ─── Extensions ──────────────────────────────────────────────

create extension if not exists "pgcrypto";


-- ============================================================
-- ROLES
-- ============================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$$;


-- ============================================================
-- TABLES
-- ============================================================

-- ─── users (menggantikan auth.users dari Supabase) ───────────

create table if not exists public.users (
  id            uuid        primary key default gen_random_uuid(),
  email         text        not null unique,
  password_hash text        not null,   -- disimpan pakai crypt() dari pgcrypto
  created_at    timestamptz not null default now()
);


-- ─── locators ────────────────────────────────────────────────

create table if not exists public.locators (
  id          uuid        primary key default gen_random_uuid(),
  code        text        not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz           -- null = active; non-null = soft-deleted
);

-- Unique active locator code (partial index ignores soft-deleted rows)
create unique index if not exists uq_locators_code_active
  on public.locators (code)
  where deleted_at is null;


-- ─── items ───────────────────────────────────────────────────

create table if not exists public.items (
  id          uuid        primary key default gen_random_uuid(),
  locator_id  uuid        not null references public.locators (id) on delete cascade,
  item_name   text        not null,
  qty         integer     not null check (qty >= 0),
  unique_id   text,                  -- nullable: manual items have no unique_id
  is_manual   boolean     not null default false,
  md_date     date,
  user_nik    text,
  user_name   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- Unique active unique_id (only when unique_id is not null)
create unique index if not exists uq_items_unique_id_active
  on public.items (unique_id)
  where deleted_at is null and unique_id is not null;

-- Constraint: manual items must not have a unique_id
alter table public.items drop constraint if exists items_manual_has_no_unique_id;
alter table public.items add constraint items_manual_has_no_unique_id
  check (not is_manual or unique_id is null);

-- Fast lookup indexes
create index if not exists idx_items_locator_id
  on public.items (locator_id);

create index if not exists idx_items_user_nik
  on public.items (user_nik);

create index if not exists idx_items_md_date
  on public.items (md_date)
  where deleted_at is null;


-- ─── profiles ────────────────────────────────────────────────
-- Referensi ke public.users (bukan auth.users)

create table if not exists public.profiles (
  id           uuid        primary key references public.users(id) on delete cascade,
  name         text        not null,
  nik          text        not null unique,
  role         text        not null default 'staff' check (role in ('staff', 'admin')),
  approved     boolean     not null default false,
  raw_password text,                 -- opsional: simpan password plaintext untuk keperluan admin view
  created_at   timestamptz not null default now()
);


-- ============================================================
-- GENERIC TRIGGERS
-- ============================================================

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists locators_updated_at on public.locators;
create trigger locators_updated_at
  before update on public.locators
  for each row execute function public.set_updated_at();

drop trigger if exists items_updated_at on public.items;
create trigger items_updated_at
  before update on public.items
  for each row execute function public.set_updated_at();


-- ============================================================
-- SESSION-BASED AUTH HELPER
-- (menggantikan auth.uid() dari Supabase)
-- ============================================================

-- Baca UUID user yang sedang login dari session variable.
-- Set dengan: SELECT set_config('app.current_user_id', '<uuid>', false);
create or replace function public.current_user_id()
returns uuid
language sql stable
set search_path = public
as $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid;
$$;

-- Login function: verifikasi email+password, set session variable, return profile.
-- Panggil ini dari aplikasi setelah koneksi dibuka.
create or replace function public.login(p_email text, p_password text)
returns table (
  user_id      uuid,
  name         text,
  nik          text,
  role         text,
  approved     boolean
)
language plpgsql security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  -- Verifikasi password dengan crypt()
  select u.id into v_user_id
  from public.users u
  where u.email = lower(trim(p_email))
    and u.password_hash = crypt(p_password, u.password_hash);

  if v_user_id is null then
    raise exception 'Email atau password salah';
  end if;

  -- Set session variable agar current_user_id() bisa dipakai di sesi ini
  perform set_config('app.current_user_id', v_user_id::text, false);

  return query
    select p.id, p.name, p.nik, p.role, p.approved
    from public.profiles p
    where p.id = v_user_id;
end;
$$;

-- Register function: buat user baru (status: unapproved staff)
create or replace function public.register(
  p_email    text,
  p_password text,
  p_name     text,
  p_nik      text
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  -- Buat user baru dengan password di-hash
  insert into public.users (email, password_hash)
  values (lower(trim(p_email)), crypt(p_password, gen_salt('bf')))
  returning id into v_user_id;

  -- Buat profile, mulai sebagai staff belum approved
  insert into public.profiles (id, name, nik, role, approved, raw_password)
  values (v_user_id, p_name, p_nik, 'staff', false, p_password);

  return v_user_id;
end;
$$;


-- ============================================================
-- FUNCTIONS
-- ============================================================

-- ─── Authorization helpers ───────────────────────────────────

create or replace function public.is_approved()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = public.current_user_id() and p.approved = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = public.current_user_id() and p.approved = true and p.role = 'admin'
  );
$$;


-- ─── Profile guard trigger ────────────────────────────────────

-- Prevent users from changing their own role / approval / NIK
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.id = public.current_user_id()
     and (new.role      is distinct from old.role
          or new.approved is distinct from old.approved
          or new.nik      is distinct from old.nik) then
    raise exception 'Anda tidak bisa mengubah role, persetujuan, atau NIK sendiri';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();


-- ─── Scan attribution trigger ─────────────────────────────────

-- Force stamp user_nik / user_name dari profile saat insert item
create or replace function public.set_item_attribution()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  select p.nik, p.name into new.user_nik, new.user_name
  from public.profiles p where p.id = public.current_user_id();

  if new.user_nik is null then
    raise exception 'Profil pengguna tidak ditemukan. Pastikan sudah login.';
  end if;

  return new;
end;
$$;

drop trigger if exists items_attribution on public.items;
create trigger items_attribution
  before insert on public.items
  for each row execute function public.set_item_attribution();


-- ─── MD-date helper ──────────────────────────────────────────

create or replace function public.get_item_md_date(p_item_name text, p_md_date date)
returns date
language sql stable
set search_path = public
as $$
  select coalesce(
    p_md_date,
    case
      when substring(p_item_name from '\b((0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01]))\b') is null
        then null
      when to_char(
          to_date(
            extract(year from current_date)::text ||
            substring(p_item_name from '\b((0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01]))\b'),
            'YYYYMMDD'
          ),
          'YYYYMMDD'
        ) = extract(year from current_date)::text ||
            substring(p_item_name from '\b((0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01]))\b')
        then to_date(
            extract(year from current_date)::text ||
            substring(p_item_name from '\b((0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01]))\b'),
            'YYYYMMDD'
          )
      else null
    end
  );
$$;


-- ─── Home list RPC ───────────────────────────────────────────

drop function if exists public.get_locator_summary();

create or replace function public.get_locator_summary()
returns table (
  id             uuid,
  code           text,
  description    text,
  item_count     bigint,
  total_qty      bigint,
  last_item_name text,
  last_updated   timestamptz,
  expired_count  bigint,
  manual_count   bigint
)
language sql stable security definer
set search_path = public
as $$
  select
    l.id,
    l.code,
    l.description,
    count(i.id)                       as item_count,
    coalesce(sum(i.qty), 0)           as total_qty,
    (
      select i2.item_name
      from public.items i2
      where i2.locator_id = l.id and i2.deleted_at is null
      order by i2.created_at desc
      limit 1
    )                                 as last_item_name,
    greatest(l.updated_at, max(i.updated_at)) as last_updated,
    count(i.id) filter (
      where public.get_item_md_date(i.item_name, i.md_date) <= current_date
    )                                 as expired_count,
    count(i.id) filter (
      where i.is_manual
        or i.unique_id is null
        or upper(coalesce(i.unique_id, '')) like 'MANUAL-%'
        or upper(coalesce(i.unique_id, '')) like '%-VACUM%'
        or lower(i.item_name) like '%manual%'
    )                                 as manual_count
  from public.locators l
  left join public.items i
    on i.locator_id = l.id and i.deleted_at is null
  where public.is_approved()
    and l.deleted_at is null
  group by l.id
  order by greatest(l.updated_at, max(i.updated_at)) desc nulls last;
$$;


-- ─── Admin RPCs ──────────────────────────────────────────────

create or replace function public.admin_set_user(user_id uuid, approved boolean, role text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  target_role   text;
  target_ok     boolean;
  admin_count   integer;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang bisa mengubah pengguna';
  end if;

  if user_id = public.current_user_id() then
    raise exception 'Admin tidak bisa mengubah akunnya sendiri';
  end if;

  if role not in ('staff', 'admin') then
    raise exception 'Role tidak valid';
  end if;

  select p.role, p.approved into target_role, target_ok
  from public.profiles p where p.id = user_id;

  if not found then
    raise exception 'Pengguna tidak ditemukan';
  end if;

  if target_role = 'admin' and target_ok and (role <> 'admin' or approved = false) then
    select count(*) into admin_count
    from public.profiles p where p.role = 'admin' and p.approved = true;

    if admin_count <= 1 then
      raise exception 'Tidak bisa mencabut admin terakhir';
    end if;
  end if;

  update public.profiles p
     set approved = $2, role = $3
   where p.id = $1;
end;
$$;


create or replace function public.admin_delete_locator(locator_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang bisa menghapus lokator';
  end if;

  update public.items i
     set deleted_at = now(), updated_at = now()
   where i.locator_id = $1 and i.deleted_at is null;

  update public.locators l
     set deleted_at = now(), updated_at = now()
   where l.id = $1 and l.deleted_at is null;
end;
$$;


create or replace function public.admin_delete_user(target_user_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  target_role text;
  target_ok   boolean;
  admin_count integer;
begin
  if not public.is_admin() then
    raise exception 'Hanya admin yang berwenang menghapus pengguna';
  end if;

  if target_user_id = public.current_user_id() then
    raise exception 'Admin tidak dapat menghapus akunnya sendiri';
  end if;

  select p.role, p.approved into target_role, target_ok
  from public.profiles p where p.id = target_user_id;

  if not found then
    raise exception 'Pengguna tidak ditemukan di database';
  end if;

  if target_role = 'admin' and target_ok then
    select count(*) into admin_count
    from public.profiles p where p.role = 'admin' and p.approved = true;

    if admin_count <= 1 then
      raise exception 'Tidak dapat menghapus admin terakhir yang aktif';
    end if;
  end if;

  -- Hapus dari public.users (cascade ke profiles otomatis)
  delete from public.users where id = target_user_id;
end;
$$;


-- ============================================================
-- GRANTS & ROW LEVEL SECURITY
-- ============================================================

grant usage on schema public to anon, authenticated;

-- Table grants
revoke all on public.users,    public.locators, public.items, public.profiles from anon;
grant select, insert, update         on public.locators to authenticated;
grant select, insert, update         on public.items     to authenticated;
grant select, update, delete         on public.profiles  to authenticated;
-- public.users: tidak di-expose ke role manapun selain superuser / fungsi security definer

-- Function grants
revoke all on function public.current_user_id()                      from anon, public;
revoke all on function public.is_approved()                          from anon, public;
revoke all on function public.is_admin()                             from anon, public;
revoke all on function public.get_item_md_date(text, date)           from anon, public;
revoke all on function public.get_locator_summary()                  from anon, public;
revoke all on function public.admin_set_user(uuid, boolean, text)    from anon, public;
revoke all on function public.admin_delete_locator(uuid)             from anon, public;
revoke all on function public.admin_delete_user(uuid)                from anon, public;

-- login & register bisa dipanggil oleh siapapun (anon)
grant execute on function public.login(text, text)                   to anon, authenticated;
grant execute on function public.register(text, text, text, text)    to anon;

grant execute on function public.current_user_id()                   to authenticated;
grant execute on function public.is_approved()                       to authenticated;
grant execute on function public.is_admin()                          to authenticated;
grant execute on function public.get_item_md_date(text, date)        to authenticated;
grant execute on function public.get_locator_summary()               to authenticated;
grant execute on function public.admin_set_user(uuid, boolean, text) to authenticated;
grant execute on function public.admin_delete_locator(uuid)          to authenticated;
grant execute on function public.admin_delete_user(uuid)             to authenticated;


-- ─── Enable RLS ──────────────────────────────────────────────

alter table public.locators enable row level security;
alter table public.items     enable row level security;
alter table public.profiles  enable row level security;


-- ─── Locator policies ────────────────────────────────────────

drop policy if exists locators_approved_read   on public.locators;
drop policy if exists locators_staff_insert    on public.locators;
drop policy if exists locators_approved_update on public.locators;

create policy locators_approved_read on public.locators
  for select to authenticated using (public.is_approved());

create policy locators_staff_insert on public.locators
  for insert to authenticated
  with check (public.is_approved() and not public.is_admin());

create policy locators_approved_update on public.locators
  for update to authenticated
  using (public.is_approved())
  with check (
    public.is_approved()
    and (
      (not public.is_admin() and deleted_at is null)
      or (public.is_admin() and deleted_at is not null)
    )
  );


-- ─── Item policies ───────────────────────────────────────────

drop policy if exists items_approved_read   on public.items;
drop policy if exists items_staff_insert    on public.items;
drop policy if exists items_approved_update on public.items;

create policy items_approved_read on public.items
  for select to authenticated using (public.is_approved());

create policy items_staff_insert on public.items
  for insert to authenticated
  with check (public.is_approved() and not public.is_admin());

create policy items_approved_update on public.items
  for update to authenticated
  using (public.is_approved())
  with check (
    public.is_approved()
    and (not public.is_admin() or deleted_at is not null)
  );


-- ─── Profile policies ────────────────────────────────────────

drop policy if exists profiles_select_own    on public.profiles;
drop policy if exists profiles_select_admin  on public.profiles;
drop policy if exists profiles_update_admin  on public.profiles;
drop policy if exists profiles_delete_admin  on public.profiles;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = public.current_user_id());

create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_admin());

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using  (public.is_admin())
  with check (public.is_admin());

create policy profiles_delete_admin on public.profiles
  for delete to authenticated
  using (public.is_admin());


-- ============================================================
-- BOOTSTRAP — Buat akun admin pertama
-- ============================================================
-- Jalankan bagian ini SEKALI setelah schema berhasil dibuat.
-- Ganti nilai di bawah sesuai kebutuhan, lalu uncomment.

-- select public.register(
--   'admin@perusahaan.com',   -- email
--   'passwordkuat123',        -- password
--   'Nama Admin',             -- nama lengkap
--   'NIK001'                  -- NIK
-- );

-- Setelah register, approve dan jadikan admin:
-- update public.profiles set role = 'admin', approved = true where nik = 'NIK001';


-- ============================================================
-- CARA PAKAI (untuk aplikasi / backend)
-- ============================================================
-- 1. Buka koneksi ke PostgreSQL dengan role 'authenticated'
-- 2. Panggil login:
--      SELECT * FROM public.login('email@contoh.com', 'password');
--    → Ini otomatis set session variable app.current_user_id
-- 3. Semua query berikutnya di sesi yang sama sudah ter-autentikasi
--    dan RLS policy aktif berdasarkan current_user_id()
--
-- Untuk register user baru (dari halaman /daftar):
--      SELECT public.register('email@contoh.com', 'password', 'Nama', 'NIK123');
-- ============================================================

