-- ============================================================
-- 000_main_query_supabase.sql
-- Warehouse Management System — Complete Supabase Schema (001–011)
-- Combined fresh-install migration for Supabase SQL Editor.
-- Covers migrations 001-011.
-- Run ONCE on a fresh Supabase project.
-- ============================================================

-- ------------------------------------------------------------
-- SOURCE: 001_init.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 001_init.sql
-- Locator List — Printec warehouse scan helper
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ─── Tables ──────────────────────────────────────────────────

create table if not exists public.locators (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,            -- stored uppercase, trimmed
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz             -- null = active; non-null = soft-deleted
);

-- Every locator has the same uniform maximum capacity.
alter table public.locators
  add column if not exists max_capacity integer not null default 10000;

-- Unique active locator code (partial index ignores soft-deleted rows)
create unique index if not exists uq_locators_code_active
  on public.locators (code)
  where deleted_at is null;

-- Keep updated_at current automatically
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

-- ─── Items ───────────────────────────────────────────────────

create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  locator_id  uuid not null references public.locators (id) on delete cascade,
  item_name   text not null,
  qty         integer not null check (qty >= 0),
  unique_id   text not null,           -- globally unique across all locators
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- Fast lookup by locator
create index if not exists idx_items_locator_id
  on public.items (locator_id);

drop trigger if exists items_updated_at on public.items;
create trigger items_updated_at
  before update on public.items
  for each row execute function public.set_updated_at();

-- ─── Grants for Supabase Roles ───────────────────────────────
-- PostgreSQL requires table-level grants before Row Level Security (RLS) policies apply.
grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.locators to anon, authenticated;
grant select, insert, update on table public.items to anon, authenticated;

-- ─── Home list RPC ───────────────────────────────────────────
-- Returns one row per active locator with computed aggregates.

drop function if exists public.get_locator_summary();

create or replace function public.get_locator_summary()
returns table (
  id             uuid,
  code           text,
  description    text,
  item_count     bigint,
  total_qty      bigint,
  last_item_name text,
  last_updated   timestamptz
)
language sql stable security definer
as $$
  select
    l.id,
    l.code,
    l.description,
    count(i.id)        as item_count,
    coalesce(sum(i.qty), 0) as total_qty,
    (
      select i2.item_name
      from public.items i2
      where i2.locator_id = l.id
        and i2.deleted_at is null
      order by i2.created_at desc
      limit 1
    )                  as last_item_name,
    greatest(
      l.updated_at,
      max(i.updated_at)
    )                  as last_updated
  from public.locators l
  left join public.items i
    on i.locator_id = l.id
   and i.deleted_at is null
  where l.deleted_at is null
  group by l.id
  order by greatest(l.updated_at, max(i.updated_at)) desc nulls last;
$$;

-- ─── Row Level Security (RLS) ────────────────────────────────

alter table public.locators enable row level security;
alter table public.items     enable row level security;

-- Policies: only authenticated role can actually read/insert/update rows.
-- Anon role gets 0 rows and cannot insert, upholding the warehouse access security model.
create policy "auth_select_locators" on public.locators
  for select to authenticated using (true);

create policy "auth_insert_locators" on public.locators
  for insert to authenticated with check (true);

create policy "auth_update_locators" on public.locators
  for update to authenticated using (true);

create policy "auth_select_items" on public.items
  for select to authenticated using (true);

create policy "auth_insert_items" on public.items
  for insert to authenticated with check (true);

create policy "auth_update_items" on public.items
  for update to authenticated using (true);

-- Grant execute on the RPC to authenticated only
revoke execute on function public.get_locator_summary() from anon, public;
grant  execute on function public.get_locator_summary() to authenticated;

-- ------------------------------------------------------------
-- SOURCE: 002_multi_user.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 002_multi_user.sql
-- Locator List — per-user scan attribution
-- ============================================================

-- Every scan remembers who entered it.
alter table public.items
  add column if not exists user_nik text,
  add column if not exists user_name text;

create index if not exists idx_items_user_nik
  on public.items (user_nik);

-- No RLS changes needed: the existing authenticated policies already cover
-- select / insert / update on these columns.

-- ------------------------------------------------------------
-- SOURCE: 003_access_control.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 003_access_control.sql
-- Server-side approval + admin enforcement. Run in Supabase SQL Editor.
-- ============================================================

-- ─── Profiles ────────────────────────────────────────────────

create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null,
  nik        text not null unique,
  role       text not null default 'staff' check (role in ('staff', 'admin')),
  approved   boolean not null default false,
  created_at timestamptz not null default now()
);

-- Backfill accounts that already existed before this migration. Those were
-- provisioned by scripts/create-users.mjs, so their metadata has a `role` key;
-- they are trusted and start approved. Accounts created later via /daftar have
-- no `role` metadata and correctly start unapproved.
insert into public.profiles (id, name, nik, role, approved)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1)),
  coalesce(nullif(u.raw_user_meta_data ->> 'nik', ''), split_part(u.email, '@', 1)),
  case when lower(coalesce(u.raw_user_meta_data ->> 'role', '')) = 'admin' then 'admin' else 'staff' end,
  u.raw_user_meta_data ? 'role'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (nik) do nothing;

-- Repair profiles created by an earlier run of this migration: re-approve and
-- re-promote any account whose auth metadata says it was provisioned as admin.
update public.profiles p
   set approved = true,
       role = case
         when lower(coalesce(u.raw_user_meta_data ->> 'role', '')) = 'admin' then 'admin'
         else p.role
       end
  from auth.users u
 where u.id = p.id
   and u.raw_user_meta_data ? 'role';

-- Create a profile for every new signup. name/nik are display data only.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, nik, role, approved)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'nik', ''), split_part(new.email, '@', 1)),
    'staff',
    false
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nobody can change their own identity/role/approval, even through a direct API call.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id = auth.uid()
     and (new.role is distinct from old.role
          or new.approved is distinct from old.approved
          or new.nik is distinct from old.nik) then
    raise exception 'You cannot change your own role, approval, or NIK';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ─── Authorization helpers (database is the only authority) ──

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.approved = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.approved = true and p.role = 'admin'
  );
$$;

revoke all on function public.is_approved() from anon;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_approved() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ─── Replace "any authenticated" policies ───────────────────

drop policy if exists auth_select_locators on public.locators;
drop policy if exists auth_insert_locators on public.locators;
drop policy if exists auth_update_locators on public.locators;
drop policy if exists auth_select_items on public.items;
drop policy if exists auth_insert_items on public.items;
drop policy if exists auth_update_items on public.items;
drop policy if exists locators_approved_read on public.locators;
drop policy if exists locators_staff_insert on public.locators;
drop policy if exists locators_approved_update on public.locators;
drop policy if exists items_approved_read on public.items;
drop policy if exists items_staff_insert on public.items;
drop policy if exists items_approved_update on public.items;

revoke all on public.locators, public.items from anon;
grant select, insert, update on public.locators, public.items to authenticated;

-- Locators: only approved users can read. Only approved staff can create or
-- edit active locators. Setting deleted_at is admin-only.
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

-- Items: only approved users can read. Only approved staff can scan/create.
-- Any approved user (including admin) may soft-delete an item, but an admin
-- cannot edit name/qty/unique_id through the API.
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

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_select_admin on public.profiles;
drop policy if exists profiles_update_admin on public.profiles;

revoke all on public.profiles from anon;
grant select, update on public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_admin());

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ─── RPCs ────────────────────────────────────────────────────

-- Home list must not leak to unapproved accounts (the function is security definer).
drop function if exists public.get_locator_summary();

create or replace function public.get_locator_summary()
returns table (
  id             uuid,
  code           text,
  description    text,
  item_count     bigint,
  total_qty      bigint,
  last_item_name text,
  last_updated   timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    l.code,
    l.description,
    count(i.id) as item_count,
    coalesce(sum(i.qty), 0) as total_qty,
    (
      select i2.item_name
      from public.items i2
      where i2.locator_id = l.id and i2.deleted_at is null
      order by i2.created_at desc
      limit 1
    ) as last_item_name,
    greatest(l.updated_at, max(i.updated_at)) as last_updated
  from public.locators l
  left join public.items i
    on i.locator_id = l.id and i.deleted_at is null
  where public.is_approved()
    and l.deleted_at is null
  group by l.id
  order by greatest(l.updated_at, max(i.updated_at)) desc nulls last;
$$;

revoke all on function public.get_locator_summary() from anon, public;
grant execute on function public.get_locator_summary() to authenticated;

-- Admin user management. Cannot touch self, cannot remove the last admin.
create or replace function public.admin_set_user(user_id uuid, approved boolean, role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_role   text;
  target_ok     boolean;
  admin_count   integer;
begin
  if not public.is_admin() then
    raise exception 'Only admins can modify users';
  end if;

  if user_id = auth.uid() then
    raise exception 'Admin cannot modify their own account';
  end if;

  if role not in ('staff', 'admin') then
    raise exception 'Invalid role';
  end if;

  select p.role, p.approved into target_role, target_ok
  from public.profiles p where p.id = user_id;

  if not found then
    raise exception 'User not found';
  end if;

  if target_role = 'admin' and target_ok and (role <> 'admin' or approved = false) then
    select count(*) into admin_count
    from public.profiles p where p.role = 'admin' and p.approved = true;

    if admin_count <= 1 then
      raise exception 'Cannot remove the last admin';
    end if;
  end if;

  update public.profiles p
     set approved = $2, role = $3
   where p.id = $1;
end;
$$;

-- Admin locator delete: soft-delete locator and its items atomically, which
-- frees the items' unique_id values for reuse.
create or replace function public.admin_delete_locator(locator_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can delete locators';
  end if;

  update public.items i
     set deleted_at = now(), updated_at = now()
   where i.locator_id = $1 and i.deleted_at is null;

  update public.locators l
     set deleted_at = now(), updated_at = now()
   where l.id = $1 and l.deleted_at is null;
end;
$$;

revoke all on function public.admin_set_user(uuid, boolean, text) from anon, public;
revoke all on function public.admin_delete_locator(uuid) from anon, public;
grant execute on function public.admin_set_user(uuid, boolean, text) to authenticated;
grant execute on function public.admin_delete_locator(uuid) to authenticated;

-- ─── Forced scan attribution ─────────────────────────────────

create or replace function public.set_item_attribution()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select p.nik, p.name into new.user_nik, new.user_name
  from public.profiles p where p.id = auth.uid();

  if new.user_nik is null then
    raise exception 'User profile not found';
  end if;

  return new;
end;
$$;

drop trigger if exists items_attribution on public.items;
create trigger items_attribution
  before insert on public.items
  for each row execute function public.set_item_attribution();

-- ============================================================
-- OPTIONAL BOOTSTRAP — only if your admin account was created via /daftar
-- (no `role` in auth metadata) and is therefore still waiting for approval:
--
-- update public.profiles set role = 'admin', approved = true
-- where nik = 'MG057';
--
-- Accounts created by scripts/create-users.mjs were already approved above,
-- so MG057 does not need this step. New /daftar users remain unapproved until
-- an admin approves them from /admin/pengguna.
-- ============================================================

-- ------------------------------------------------------------
-- SOURCE: 004_manual_items_and_md.sql
-- ------------------------------------------------------------
-- ─────────────────────────────────────────────────────────────
-- 004_manual_items_and_md.sql
-- Manual items have no unique_id. Expiry is derived from an explicit
-- md_date (manual input) or an embedded MMDD suffix (scanned items).
-- ─────────────────────────────────────────────────────────────

alter table public.items alter column unique_id drop not null;
alter table public.items add column if not exists is_manual boolean not null default false;
alter table public.items add column if not exists md_date date;

-- One Part Number = one QR code: stock is aggregated per (locator, item).
drop index if exists public.uq_items_unique_id_active;
create index if not exists idx_items_locator_item_active
  on public.items (locator_id, item_name)
  where deleted_at is null;

alter table public.items drop constraint if exists items_manual_has_no_unique_id;
alter table public.items add constraint items_manual_has_no_unique_id
  check (not is_manual or unique_id is null);

create index if not exists idx_items_md_date
  on public.items (md_date)
  where deleted_at is null;

-- Effective MD date: explicit manual date wins, otherwise MMDD from item name.
create or replace function public.get_item_md_date(p_item_name text, p_md_date date)
returns date
language sql
stable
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

revoke all on function public.get_item_md_date(text, date) from anon, public;
grant execute on function public.get_item_md_date(text, date) to authenticated;

-- Home summary now carries global expiry/manual counts.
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
  manual_count   bigint,
  max_capacity   integer,
  used_capacity  bigint,
  available_capacity bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    l.code,
    l.description,
    count(i.id) as item_count,
    coalesce(sum(i.qty), 0) as total_qty,
    (
      select i2.item_name
      from public.items i2
      where i2.locator_id = l.id and i2.deleted_at is null
      order by i2.created_at desc
      limit 1
    ) as last_item_name,
    greatest(l.updated_at, max(i.updated_at)) as last_updated,
    count(i.id) filter (
      where public.get_item_md_date(i.item_name, i.md_date) <= current_date
    ) as expired_count,
    count(i.id) filter (
      where i.is_manual
        or i.unique_id is null
        or upper(coalesce(i.unique_id, '')) like 'MANUAL-%'
        or upper(coalesce(i.unique_id, '')) like '%-VACUM%'
        or lower(i.item_name) like '%manual%'
    ) as manual_count,
    l.max_capacity,
    coalesce(sum(i.qty), 0) as used_capacity,
    (l.max_capacity - coalesce(sum(i.qty), 0)) as available_capacity
  from public.locators l
  left join public.items i
    on i.locator_id = l.id and i.deleted_at is null
  where public.is_approved()
    and l.deleted_at is null
  group by l.id
  order by greatest(l.updated_at, max(i.updated_at)) desc nulls last;
$$;

revoke all on function public.get_locator_summary() from anon, public;
grant execute on function public.get_locator_summary() to authenticated;

-- ------------------------------------------------------------
-- SOURCE: 005_admin_delete_and_view_passwords.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 005_admin_delete_and_view_passwords.sql
-- 1. admin_delete_user RPC function so Admin can delete users
-- 2. removed_sensitive_column is not stored (sanitized; dropped by 009)
-- ============================================================

-- (removed_sensitive_column storage removed for security; 009 drops legacy column)

-- Update handle_new_user trigger (no removed_sensitive_column)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, nik, role, approved)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'nik', ''), split_part(new.email, '@', 1)),
    'staff',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ─── 2. Delete policy on profiles for admins ──────────────────

grant delete on public.profiles to authenticated;

drop policy if exists profiles_delete_admin on public.profiles;
create policy profiles_delete_admin on public.profiles
  for delete to authenticated
  using (public.is_admin());

-- ─── 3. admin_delete_user RPC ─────────────────────────────────

create or replace function public.admin_delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_role text;
  target_ok   boolean;
  admin_count integer;
begin
  if not public.is_admin() then
    raise exception 'Only admins are authorized to delete users';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Admin cannot delete their own account';
  end if;

  select p.role, p.approved into target_role, target_ok
  from public.profiles p where p.id = target_user_id;

  if not found then
    raise exception 'User not found in the database';
  end if;

  if target_role = 'admin' and target_ok then
    select count(*) into admin_count
    from public.profiles p where p.role = 'admin' and p.approved = true;

    if admin_count <= 1 then
      raise exception 'Cannot delete the last active admin';
    end if;
  end if;

  -- Delete from auth.users (cascades to profiles)
  delete from auth.users where id = target_user_id;

  -- Ensure row is deleted from profiles
  delete from public.profiles where id = target_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from anon, public;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ------------------------------------------------------------
-- SOURCE: 006_outbound_and_relocation.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 006_outbound_and_relocation.sql
-- Features: Outbound and Moving (Relocation Between Locators)
-- ============================================================

-- ─── 1. Status & Attribution on the Items Table ─────────────
alter table public.items
  add column if not exists status text not null default 'in_storage'
  check (status in ('in_storage', 'dispatched', 'transferred'));

alter table public.items
  add column if not exists dispatched_at timestamptz,
  add column if not exists dispatched_by text,
  add column if not exists dispatch_note text;

create index if not exists idx_items_status on public.items (status)
  where deleted_at is null;

-- Refresh get_locator_summary() now that items.status exists so capacity and
-- counts reflect active in-storage items accurately.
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
  manual_count   bigint,
  max_capacity   integer,
  used_capacity  bigint,
  available_capacity bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    l.code,
    l.description,
    count(i.id) filter (where i.status = 'in_storage') as item_count,
    coalesce(sum(i.qty) filter (where i.status = 'in_storage'), 0) as total_qty,
    (
      select i2.item_name
      from public.items i2
      where i2.locator_id = l.id
        and i2.deleted_at is null
        and i2.status = 'in_storage'
      order by i2.created_at desc
      limit 1
    ) as last_item_name,
    greatest(l.updated_at, max(i.updated_at)) as last_updated,
    count(i.id) filter (
      where i.status = 'in_storage'
        and public.get_item_md_date(i.item_name, i.md_date) <= current_date
    ) as expired_count,
    count(i.id) filter (
      where i.status = 'in_storage'
        and (
          i.is_manual
          or upper(coalesce(i.unique_id, '')) like 'MANUAL-%'
          or upper(coalesce(i.unique_id, '')) like '%-VACUM%'
          or lower(i.item_name) like '%manual%'
        )
    ) as manual_count,
    l.max_capacity,
    coalesce(sum(i.qty) filter (where i.status = 'in_storage'), 0) as used_capacity,
    (l.max_capacity - coalesce(sum(i.qty) filter (where i.status = 'in_storage'), 0)) as available_capacity
  from public.locators l
  left join public.items i
    on i.locator_id = l.id and i.deleted_at is null
  where public.is_approved()
    and l.deleted_at is null
  group by l.id
  order by greatest(l.updated_at, max(i.updated_at)) desc nulls last;
$$;

revoke all on function public.get_locator_summary() from anon, public;
grant execute on function public.get_locator_summary() to authenticated;

-- Active occupancy for a locator (in-storage rows only).
create or replace function public.locator_occupancy(p_locator_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total integer;
begin
  select coalesce(sum(i.qty), 0)::integer into v_total
  from public.items i
  where i.locator_id = p_locator_id
    and i.deleted_at is null
    and i.status = 'in_storage';

  return v_total;
end;
$$;

revoke all on function public.locator_occupancy(uuid) from anon, public;
grant execute on function public.locator_occupancy(uuid) to authenticated;

-- Enforce the uniform locator capacity for all item writes.
create or replace function public.enforce_item_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_capacity integer;
  v_used integer;
begin
  if new.deleted_at is not null
     or new.status <> 'in_storage'
     or coalesce(new.qty, 0) <= 0 then
    return new;
  end if;

  select l.max_capacity into v_max_capacity
  from public.locators l
  where l.id = new.locator_id;

  if v_max_capacity is null then
    return new;
  end if;

  select coalesce(sum(i.qty), 0)::integer into v_used
  from public.items i
  where i.locator_id = new.locator_id
    and i.deleted_at is null
    and i.status = 'in_storage'
    and (tg_op = 'INSERT' or i.id <> new.id);

  if v_used + new.qty > v_max_capacity then
    raise exception 'Target locator is at full capacity';
  end if;

  return new;
end;
$$;

drop trigger if exists items_capacity on public.items;
create trigger items_capacity
  before insert or update on public.items
  for each row execute function public.enforce_item_capacity();

-- ─── 2. Outbound Transactions Table (Outbound Log) ──────────
create table if not exists public.outbound_transactions (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references public.items(id) on delete cascade,
  locator_id      uuid not null references public.locators(id) on delete cascade,
  item_name       text not null,
  qty             integer not null check (qty > 0),
  unique_id       text,
  md_date         date,
  is_expired      boolean not null default false,
  order_number    text,                     -- Delivery Note / DO / Work Order Number
  destination     text,                     -- Production / Customer / Destination Location
  note            text,
  user_nik        text not null,
  user_name       text not null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_outbound_locator_id on public.outbound_transactions (locator_id);
create index if not exists idx_outbound_user_nik on public.outbound_transactions (user_nik);
create index if not exists idx_outbound_created_at on public.outbound_transactions (created_at desc);

-- ─── 3. Item Relocations Table (Rack Transfer Log) ──────────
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

-- Policies: approved users can read and record transactions
create policy outbound_approved_read on public.outbound_transactions
  for select to authenticated using (public.is_approved());

create policy outbound_approved_insert on public.outbound_transactions
  for insert to authenticated with check (public.is_approved());

create policy relocations_approved_read on public.item_relocations
  for select to authenticated using (public.is_approved());

create policy relocations_approved_insert on public.item_relocations
  for insert to authenticated with check (public.is_approved());

-- ─── 5. RPC: Dispatch Item (Stock Out) ───────────────────────
-- Decreases item quantity or marks it 'dispatched' when depleted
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
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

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

  v_is_expired := (public.get_item_md_date(v_item.item_name, v_item.md_date) <= current_date);

  -- Record outbound transaction
  insert into public.outbound_transactions (
    item_id, locator_id, item_name, qty, unique_id, md_date, is_expired,
    order_number, destination, note, user_nik, user_name
  ) values (
    v_item.id, v_item.locator_id, v_item.item_name, p_qty, v_item.unique_id, v_item.md_date,
    v_is_expired, p_order_number, p_destination, p_note, v_user_nik, v_user_name
  );

  -- Update item stock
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

-- ─── 6. RPC: Relocate Item (Move Between Locators) ───────────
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
  v_used integer;
  v_user_nik text;
  v_user_name text;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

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

  -- Record relocation log
  insert into public.item_relocations (
    item_id, from_locator_id, to_locator_id, item_name, unique_id, qty,
    user_nik, user_name, note
  ) values (
    v_item.id, v_item.locator_id, p_to_locator_id, v_item.item_name, v_item.unique_id,
    p_qty, v_user_nik, v_user_name, p_note
  );

  -- Full move: just update locator_id
  if p_qty = v_item.qty then
    update public.items
    set locator_id = p_to_locator_id,
        updated_at = now()
    where id = v_item.id;
  else
    -- Partial move: reduce the source and update or create the destination aggregate row.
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
          updated_at = now()
      where id = v_dest_item.id;
    else
      insert into public.items (
        locator_id, item_name, qty, unique_id, is_manual, md_date,
        user_nik, user_name, status
      ) values (
        p_to_locator_id, v_item.item_name, p_qty, null, v_item.is_manual, v_item.md_date,
        v_user_nik, v_user_name, 'in_storage'
      );
    end if;
  end if;
end;
$$;

revoke all on function public.dispatch_item(uuid, integer, text, text, text) from anon, public;
revoke all on function public.relocate_item(uuid, uuid, integer, text) from anon, public;
grant execute on function public.dispatch_item(uuid, integer, text, text, text) to authenticated;
grant execute on function public.relocate_item(uuid, uuid, integer, text) to authenticated;

-- ------------------------------------------------------------
-- SOURCE: 007_scan_move_and_keterangan.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration: 007_scan_move_and_keterangan.sql
-- Adds items.keterangan, atomic scan_item RPC (insert or MOVE),
-- and updates dispatch_item / relocate_item to maintain keterangan.
-- ============================================================

-- ─── 1. Notes column on the items table ─────────────────────
alter table public.items
  add column if not exists keterangan text;

-- ─── 2. RPC: scan_item (Increment aggregate or insert new stock) ─
drop function if exists public.scan_item(uuid, text, integer, text, date);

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

  -- Lock the target locator first.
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

  return v_result;
end;
$$;

revoke all on function public.scan_item(uuid, text, integer, date) from anon, public;
grant execute on function public.scan_item(uuid, text, integer, date) to authenticated;

-- ─── 3. RPC: dispatch_item overwrites notes with 'OUT' ────────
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
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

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

  v_is_expired := (public.get_item_md_date(v_item.item_name, v_item.md_date) <= current_date);

  -- Record outbound transaction
  insert into public.outbound_transactions (
    item_id, locator_id, item_name, qty, unique_id, md_date, is_expired,
    order_number, destination, note, user_nik, user_name
  ) values (
    v_item.id, v_item.locator_id, v_item.item_name, p_qty, v_item.unique_id, v_item.md_date,
    v_is_expired, p_order_number, p_destination, p_note, v_user_nik, v_user_name
  );

  -- Update item stock and overwrite notes with 'OUT'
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

-- ─── 4. RPC: relocate_item overwrites notes with the MOVE text ─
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
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  select p.nik, p.name into v_user_nik, v_user_name
  from public.profiles p where p.id = auth.uid();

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

  -- Record relocation log
  insert into public.item_relocations (
    item_id, from_locator_id, to_locator_id, item_name, unique_id, qty,
    user_nik, user_name, note
  ) values (
    v_item.id, v_item.locator_id, p_to_locator_id, v_item.item_name, v_item.unique_id,
    p_qty, v_user_nik, v_user_name, coalesce(nullif(trim(p_note), ''), v_move_note)
  );

  -- Full move: just update locator_id and the MOVE note
  if p_qty = v_item.qty then
    update public.items
    set locator_id = p_to_locator_id,
        keterangan = v_move_note,
        updated_at = now()
    where id = v_item.id;
  else
    -- Partial move: reduce the source and update or create the destination aggregate row.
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

-- ------------------------------------------------------------
-- SOURCE: 008_excel_parity.sql
-- ------------------------------------------------------------
create extension if not exists pgcrypto;

create table if not exists public.parts_master (
  part text primary key,
  description text,
  color text,
  qty integer not null default 500 check (qty >= 0),
  from_loc text,
  to_loc text,
  packing text,
  workcentre text,
  countpoint boolean not null default false,
  include boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.inventory_lot (
  id uuid primary key default gen_random_uuid(),
  locator_id uuid not null references public.locators (id) on delete restrict,
  part text references public.parts_master (part) on delete set null,
  item_name text not null,
  qty integer not null check (qty >= 0),
  unique_code text,
  is_manual boolean not null default false,
  md_date date,
  status text not null default 'in_storage' check (status in ('in_storage', 'dispatched', 'transferred', 'returned', 'thrown', 'archived')),
  keterangan text,
  user_nik text,
  user_name text,
  created_by uuid references public.profiles (id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint inventory_lot_manual_has_no_unique check (not is_manual or unique_code is null)
);

create unique index if not exists uq_inventory_lot_unique_active
  on public.inventory_lot (unique_code)
  where deleted_at is null and unique_code is not null;
create index if not exists idx_inventory_lot_locator on public.inventory_lot (locator_id) where deleted_at is null;
create index if not exists idx_inventory_lot_part on public.inventory_lot (part) where deleted_at is null;
create index if not exists idx_inventory_lot_md_date on public.inventory_lot (md_date) where deleted_at is null;
create index if not exists idx_inventory_lot_status on public.inventory_lot (status) where deleted_at is null;

create table if not exists public.labels (
  id uuid primary key default gen_random_uuid(),
  unique_code text not null unique,
  part text not null references public.parts_master (part) on delete restrict,
  qty integer not null check (qty > 0),
  md_date date,
  print_type text not null default 'thermal' check (print_type in ('thermal', 'a4')),
  recreated_from uuid references public.labels (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.scan_pending (
  id uuid primary key default gen_random_uuid(),
  locator_code text,
  locator_id uuid references public.locators (id) on delete set null,
  part text references public.parts_master (part) on delete set null,
  description text,
  qty integer not null check (qty > 0),
  unique_code text not null,
  mode text,
  parse_version text not null default 'canonical' check (parse_version in ('canonical', 'legacy')),
  label_id uuid references public.labels (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'committed', 'failed')),
  error text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_scan_pending_status on public.scan_pending (status, created_at);
create unique index if not exists uq_scan_pending_pending_unique
  on public.scan_pending (unique_code)
  where status = 'pending';

create table if not exists public.trx_current (
  id uuid primary key default gen_random_uuid(),
  part text references public.parts_master (part) on delete set null,
  qty integer not null check (qty > 0),
  unique_code text,
  locator text not null,
  mode text,
  label_id uuid references public.labels (id) on delete set null,
  lot_id uuid references public.inventory_lot (id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists idx_trx_unique_code on public.trx_current (unique_code);
create index if not exists idx_trx_locator on public.trx_current (locator);
create index if not exists idx_trx_occurred_at on public.trx_current (occurred_at desc);
create index if not exists idx_trx_archived on public.trx_current (archived_at) where archived_at is null;

create table if not exists public.out_prepare (
  id uuid primary key default gen_random_uuid(),
  trx_id uuid not null unique references public.trx_current (id) on delete cascade,
  part text,
  qty integer not null check (qty > 0),
  unique_code text not null,
  locator text not null default 'OUT PREPARE',
  occurred_at timestamptz not null default now()
);

alter table public.outbound_transactions
  add column if not exists trx_id uuid references public.trx_current (id) on delete set null,
  add column if not exists lot_id uuid references public.inventory_lot (id) on delete set null,
  add column if not exists part text,
  add column if not exists unique_code text,
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

alter table public.item_relocations
  add column if not exists trx_id uuid references public.trx_current (id) on delete set null,
  add column if not exists lot_id uuid references public.inventory_lot (id) on delete set null,
  add column if not exists part text,
  add column if not exists unique_code text,
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

create index if not exists idx_outbound_trx_id on public.outbound_transactions (trx_id);
create index if not exists idx_outbound_unique_code on public.outbound_transactions (unique_code);
create index if not exists idx_relocation_trx_id on public.item_relocations (trx_id);
create index if not exists idx_relocation_unique_code on public.item_relocations (unique_code);

create table if not exists public.throw_allocation (
  id uuid primary key default gen_random_uuid(),
  trx_id uuid not null references public.trx_current (id) on delete cascade,
  lot_id uuid not null references public.inventory_lot (id) on delete restrict,
  qty integer not null check (qty > 0),
  cumulative_qty integer not null check (cumulative_qty > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_throw_trx on public.throw_allocation (trx_id);

create table if not exists public.log_entry (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('IN', 'MOVE', 'OUT', 'OUT PREPARE', 'RE', 'THROW', 'ARCHIVE')),
  ref_trx_id uuid references public.trx_current (id) on delete set null,
  ref_outbound_id uuid references public.outbound_transactions (id) on delete set null,
  ref_relocation_id uuid references public.item_relocations (id) on delete set null,
  week_ending date not null,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  archived_at timestamptz
);

create index if not exists idx_log_week_ending on public.log_entry (week_ending);
create index if not exists idx_log_event_type on public.log_entry (event_type);
create index if not exists idx_log_occurred_at on public.log_entry (occurred_at desc);
create index if not exists idx_log_archived on public.log_entry (archived_at) where archived_at is null;

create table if not exists public.log_archive (
  id uuid primary key default gen_random_uuid(),
  week_ending date not null,
  log_entry_id uuid not null references public.log_entry (id) on delete cascade,
  archived_at timestamptz not null default now(),
  unique (week_ending, log_entry_id)
);

create table if not exists public.output_archive (
  id uuid primary key default gen_random_uuid(),
  week_ending date not null,
  trx_id uuid not null,
  archived_at timestamptz not null default now(),
  unique (week_ending, trx_id)
);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.stamp_attribution()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    select p.nik, p.name into new.user_nik, new.user_name
    from public.profiles p where p.id = auth.uid();
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists parts_master_updated_at on public.parts_master;
create trigger parts_master_updated_at before update on public.parts_master
  for each row execute function public.set_updated_at();

drop trigger if exists inventory_lot_updated_at on public.inventory_lot;
create trigger inventory_lot_updated_at before update on public.inventory_lot
  for each row execute function public.set_updated_at();

drop trigger if exists scan_pending_updated_at on public.scan_pending;
create trigger scan_pending_updated_at before update on public.scan_pending
  for each row execute function public.set_updated_at();

drop trigger if exists inventory_lot_attribution on public.inventory_lot;
create trigger inventory_lot_attribution before insert on public.inventory_lot
  for each row execute function public.stamp_attribution();

drop trigger if exists scan_pending_attribution on public.scan_pending;
create trigger scan_pending_attribution before insert on public.scan_pending
  for each row execute function public.stamp_attribution();

drop trigger if exists outbound_attribution on public.outbound_transactions;
create trigger outbound_attribution before insert on public.outbound_transactions
  for each row execute function public.stamp_attribution();

drop trigger if exists relocation_attribution on public.item_relocations;
create trigger relocation_attribution before insert on public.item_relocations
  for each row execute function public.stamp_attribution();

insert into public.parts_master (part, description, qty)
select
  regexp_replace(i.item_name, '\s?\d{4}$', ''),
  'na',
  sum(i.qty)::integer
from public.items i
where i.deleted_at is null
  and nullif(trim(regexp_replace(i.item_name, '\s?\d{4}$', '')), '') is not null
group by 1
on conflict (part) do nothing;

with src as (
  select
    i.id as item_id,
    i.item_name,
    i.qty,
    i.unique_id,
    i.is_manual,
    i.md_date,
    i.status,
    i.keterangan,
    i.user_nik,
    i.user_name,
    i.created_at,
    l.id as locator_id,
    l.code as locator_code,
    p.id as profile_id,
    regexp_replace(i.item_name, '\s?\d{4}$', '') as part
  from public.items i
  join public.locators l on l.id = i.locator_id
  left join public.profiles p on p.nik = i.user_nik
  where i.deleted_at is null
    and not exists (
      select 1
      from public.inventory_lot il
      where il.locator_id = i.locator_id
        and il.item_name = i.item_name
        and il.qty = i.qty
        and il.unique_code is not distinct from i.unique_id
        and il.md_date is not distinct from i.md_date
        and il.occurred_at = i.created_at
    )
),
new_lot as (
  insert into public.inventory_lot (
    locator_id, part, item_name, qty, unique_code, is_manual, md_date,
    status, keterangan, user_nik, user_name, created_by, occurred_at, created_at
  )
  select
    s.locator_id, s.part, s.item_name, s.qty, s.unique_id, s.is_manual, s.md_date,
    s.status, s.keterangan, s.user_nik, s.user_name, s.profile_id, s.created_at, s.created_at
  from src s
  returning id, locator_id, part, item_name, qty, unique_code, md_date, keterangan,
           user_nik, user_name, created_by, occurred_at
),
new_trx as (
  insert into public.trx_current (
    part, qty, unique_code, locator, mode, lot_id, occurred_at, created_by
  )
  select
    nl.part, nl.qty, nl.unique_code, l.code, null, nl.id, nl.occurred_at, nl.created_by
  from new_lot nl
  join public.locators l on l.id = nl.locator_id
  returning id, lot_id, part, qty, unique_code, occurred_at, created_by
),
log_in as (
  insert into public.log_entry (
    event_type, ref_trx_id, week_ending, payload, occurred_at, created_by
  )
  select
    'IN',
    nt.id,
    date_trunc('week', nt.occurred_at::date)::date + 5,
    jsonb_build_object(
      'part', nt.part,
      'qty', nt.qty,
      'unique_code', nt.unique_code,
      'locator', null
    ),
    nt.occurred_at,
    nt.created_by
  from new_trx nt
),
log_history as (
  insert into public.log_entry (
    event_type, ref_trx_id, week_ending, payload, occurred_at, created_by
  )
  select
    case when upper(coalesce(nl.keterangan, '')) like 'OUT%' then 'OUT' else 'MOVE' end,
    nt.id,
    date_trunc('week', nt.occurred_at::date)::date + 5,
    jsonb_build_object(
      'part', nl.part,
      'qty', nl.qty,
      'unique_code', nl.unique_code,
      'locator', null
    ),
    nt.occurred_at,
    nl.created_by
  from new_lot nl
  join new_trx nt on nt.lot_id = nl.id
  where upper(coalesce(nl.keterangan, '')) like 'OUT%'
     or upper(coalesce(nl.keterangan, '')) like 'MOVE%'
)
select 1;

create or replace function public.create_scan_pending(
  p_locator text,
  p_part text,
  p_qty integer,
  p_unique_code text,
  p_locator_id uuid default null,
  p_description text default null,
  p_mode text default null,
  p_parse_version text default 'canonical',
  p_label_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_locator text;
  v_part text;
  v_unique_code text;
  v_locator_id uuid := p_locator_id;
  v_parse_version text;
  v_id uuid;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  v_locator := upper(trim(coalesce(p_locator, '')));
  if v_locator in ('NA', 'N-OUT', '#OUT.', 'OUT.') then
    v_locator := 'OUT';
  end if;
  v_locator := rtrim(ltrim(v_locator, '#'), '.');
  if v_locator = '' then
    raise exception 'Scan locator is required';
  end if;

  v_part := upper(trim(coalesce(p_part, '')));
  if v_part = '' then
    raise exception 'Invalid scanned part';
  end if;

  v_unique_code := trim(coalesce(p_unique_code, ''));
  if v_unique_code = '' then
    raise exception 'Invalid scanned unique code';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Scan quantity must be greater than zero';
  end if;

  v_parse_version := case when p_parse_version = 'legacy' then 'legacy' else 'canonical' end;

  insert into public.parts_master (part, description)
  values (v_part, coalesce(nullif(trim(p_description), ''), 'na'))
  on conflict (part) do nothing;

  if v_locator_id is null then
    select id into v_locator_id
    from public.locators
    where code = v_locator and deleted_at is null
    limit 1;
  end if;

  select id into v_id
  from public.scan_pending
  where unique_code = v_unique_code
    and status = 'pending'
    and (created_by = auth.uid() or public.is_admin())
  limit 1;

  if v_id is not null then
    update public.scan_pending
       set locator_code = v_locator,
           locator_id = v_locator_id,
           part = v_part,
           description = coalesce(nullif(trim(p_description), ''), 'na'),
           qty = p_qty,
           mode = nullif(trim(coalesce(p_mode, '')), ''),
           parse_version = v_parse_version,
           label_id = p_label_id,
           error = null,
           updated_at = now()
     where id = v_id
       and (created_by = auth.uid() or public.is_admin());
    return v_id;
  end if;

  insert into public.scan_pending (
    locator_code, locator_id, part, description, qty, unique_code,
    mode, parse_version, label_id, status, created_by
  )
  values (
    v_locator, v_locator_id, v_part,
    coalesce(nullif(trim(p_description), ''), 'na'), p_qty, v_unique_code,
    nullif(trim(coalesce(p_mode, '')), ''), v_parse_version, p_label_id,
    'pending', auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.current_week_ending()
returns date language sql stable set search_path = public as $$
  select date_trunc('week', current_date)::date + 5;
$$;

create or replace function public.submit_scan(p_pending_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_pending public.scan_pending%rowtype;
  v_trx_id uuid;
  v_occurred timestamptz := now();
  v_raw_locator text;
  v_locator text;
  v_event_type text;
  v_source_locator_id uuid;
  v_remaining integer;
  v_item record;
  v_user_nik text;
  v_user_name text;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  select * into v_pending
  from public.scan_pending
  where id = p_pending_id and status = 'pending'
  for update;

  if not found then
    raise exception 'Scan queue entry not found or already processed';
  end if;

  v_raw_locator := upper(trim(coalesce(v_pending.locator_code, '')));

  if upper(coalesce(v_pending.mode, '')) in ('K', 'RETURN') or v_raw_locator = 'RETURN' then
    raise exception 'RETURN flow has been removed';
  end if;

  v_locator := v_raw_locator;
  if v_locator = 'OUT PREPARE' then
    v_locator := 'OUT';
    v_event_type := 'OUT PREPARE';
  elsif v_locator = 'OUT' then
    v_event_type := 'OUT';
  else
    v_event_type := 'IN';
  end if;

  insert into public.trx_current (
    part, qty, unique_code, locator, mode, label_id, occurred_at, created_by
  )
  values (
    v_pending.part, v_pending.qty, v_pending.unique_code, v_locator,
    v_pending.mode, v_pending.label_id, v_occurred, auth.uid()
  )
  returning id into v_trx_id;

  if v_raw_locator = 'OUT PREPARE' then
    insert into public.out_prepare (trx_id, part, qty, unique_code, locator, occurred_at)
    values (v_trx_id, v_pending.part, v_pending.qty, v_pending.unique_code, 'OUT PREPARE', v_occurred);
  end if;

  if v_event_type in ('OUT', 'OUT PREPARE') then
    select p.nik, p.name into v_user_nik, v_user_name
    from public.profiles p where p.id = auth.uid();

    if v_user_nik is null then
      raise exception 'User profile not found';
    end if;

    v_source_locator_id := v_pending.locator_id;
    if v_source_locator_id is null then
      select i.locator_id into v_source_locator_id
      from public.items i
      where i.item_name = v_pending.part
        and i.deleted_at is null
        and i.status = 'in_storage'
        and i.qty > 0
      order by i.md_date asc nulls last, i.created_at asc
      limit 1;
    end if;

    if v_source_locator_id is null then
      raise exception 'Insufficient stock for part % in the source locator', v_pending.part;
    end if;

    v_remaining := v_pending.qty;

    for v_item in
      select i.*
      from public.items i
      where i.locator_id = v_source_locator_id
        and i.item_name = v_pending.part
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
            dispatch_note = coalesce(v_pending.mode, v_event_type),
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
      raise exception 'Insufficient stock for part % in the source locator', v_pending.part;
    end if;
  end if;

  insert into public.log_entry (event_type, ref_trx_id, week_ending, payload, occurred_at, created_by)
  values (
    v_event_type,
    v_trx_id,
    public.current_week_ending(),
    jsonb_build_object(
      'part', v_pending.part,
      'qty', v_pending.qty,
      'unique_code', v_pending.unique_code,
      'locator', v_locator
    ),
    v_occurred,
    auth.uid()
  );

  update public.scan_pending
     set status = 'committed', error = null, updated_at = now()
   where id = p_pending_id;

  return v_trx_id;
end;
$$;

create or replace function public.throw_lot(
  p_part text,
  p_total_qty integer,
  p_unique_code text default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_trx_id uuid;
  v_unique text := coalesce(
    nullif(trim(p_unique_code), ''),
    'THROW-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text, 1, 8)
  );
  v_remaining integer;
  v_take integer;
  v_cum integer := 0;
  v_lot record;
begin
  if not public.is_admin() then
    raise exception 'Only admins can perform THROW';
  end if;

  if p_total_qty is null or p_total_qty <= 0 then
    raise exception 'THROW quantity must be greater than zero';
  end if;

  if not exists (select 1 from public.parts_master pm where pm.part = p_part) then
    raise exception 'Part % not found in master data', p_part;
  end if;

  insert into public.trx_current (part, qty, unique_code, locator, mode, occurred_at, created_by)
  values (p_part, p_total_qty, v_unique, 'THROW', 'THROW', now(), auth.uid())
  returning id into v_trx_id;

  v_remaining := p_total_qty;

  for v_lot in
    select il.*
    from public.inventory_lot il
    where il.part = p_part
      and il.status = 'in_storage'
      and il.deleted_at is null
      and il.qty > 0
    order by il.md_date asc nulls last, il.created_at asc
    for update
  loop
    v_take := least(v_lot.qty, v_remaining);
    exit when v_take <= 0;

    insert into public.throw_allocation (trx_id, lot_id, qty, cumulative_qty)
    values (v_trx_id, v_lot.id, v_take, v_cum + v_take);

    update public.inventory_lot
       set qty = qty - v_take,
           status = case when qty - v_take = 0 then 'thrown' else status end,
           updated_at = now()
     where id = v_lot.id;

    v_remaining := v_remaining - v_take;
    v_cum := v_cum + v_take;
  end loop;

  if v_remaining > 0 then
    raise exception 'Insufficient lot stock; the remaining % cannot be thrown', v_remaining;
  end if;

  insert into public.log_entry (event_type, ref_trx_id, week_ending, payload, occurred_at, created_by)
  values (
    'THROW',
    v_trx_id,
    public.current_week_ending(),
    jsonb_build_object('part', p_part, 'qty', v_cum, 'unique_code', v_unique),
    now(),
    auth.uid()
  );
end;
$$;

create or replace function public.archive_week(p_week_ending date)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can archive a week';
  end if;

  insert into public.log_archive (week_ending, log_entry_id)
  select p_week_ending, le.id
  from public.log_entry le
  where le.week_ending = p_week_ending and le.archived_at is null
  on conflict do nothing;

  insert into public.output_archive (week_ending, trx_id)
  select p_week_ending, t.id
  from public.trx_current t
  where t.occurred_at >= (p_week_ending - interval '6 days')
    and t.occurred_at < (p_week_ending + interval '1 day')
    and t.archived_at is null
  on conflict do nothing;

  delete from public.trx_current t
  where t.archived_at is null
    and t.occurred_at >= (p_week_ending - interval '6 days')
    and t.occurred_at < (p_week_ending + interval '1 day')
    and exists (
      select 1 from public.trx_current o
      where o.unique_code = t.unique_code
        and o.locator = 'OUT'
        and o.archived_at is null
    );

  update public.trx_current
     set archived_at = now()
   where archived_at is null
     and occurred_at >= (p_week_ending - interval '6 days')
     and occurred_at < (p_week_ending + interval '1 day');

  update public.log_entry
     set archived_at = now()
   where archived_at is null
     and week_ending = p_week_ending;
end;
$$;

create or replace function public.get_inventory_lots(p_locator text, p_part text)
returns table (
  id uuid,
  locator text,
  part text,
  description text,
  qty integer,
  md text,
  unique_code text,
  is_manual boolean,
  status text
)
language sql stable security definer set search_path = public as $$
  select
    il.id,
    l.code,
    il.part,
    coalesce(pm.description, 'na'),
    il.qty,
    case
      when il.md_date is not null then to_char(il.md_date, 'MMDD')
      else substring(il.item_name from '(\d{4})$')
    end,
    il.unique_code,
    il.is_manual,
    il.status
  from public.inventory_lot il
  join public.locators l on l.id = il.locator_id
  left join public.parts_master pm on pm.part = il.part
  where public.is_approved()
    and il.deleted_at is null
    and (p_locator is null or l.code ilike '%' || p_locator || '%')
    and (p_part is null or il.part ilike '%' || p_part || '%')
  order by il.md_date asc nulls last, l.code, il.part;
$$;

create or replace function public.get_log_rows(p_from date, p_to date)
returns table (
  id uuid,
  part text,
  qty integer,
  "unique" text,
  locator text,
  "time" text,
  status text,
  week text
)
language sql stable security definer set search_path = public as $$
  select
    le.id,
    le.payload ->> 'part',
    coalesce((le.payload ->> 'qty')::integer, 0),
    le.payload ->> 'unique_code',
    le.payload ->> 'locator',
    to_char(le.occurred_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'),
    le.event_type,
    to_char(le.week_ending, 'YYYY-MM-DD')
  from public.log_entry le
  where public.is_approved()
    and (p_from is null or le.week_ending >= p_from)
    and (p_to is null or le.week_ending <= p_to)
  order by le.occurred_at desc;
$$;

create or replace function public.record_label(
  p_part text,
  p_qty integer,
  p_print_type text,
  p_mode text
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_part text := upper(trim(coalesce(p_part, '')));
  v_unique_code text;
begin
  if not public.is_approved() then
    raise exception 'Access denied: account not approved';
  end if;

  if v_part = '' then
    raise exception 'Part is required';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;

  v_unique_code := v_part;

  insert into public.labels (unique_code, part, qty, print_type, created_by)
  values (v_unique_code, v_part, p_qty, p_print_type, auth.uid())
  on conflict (unique_code) do update
     set part = excluded.part,
         qty = excluded.qty,
         print_type = excluded.print_type;

  if upper(coalesce(p_mode, '')) = 'RE' then
    insert into public.log_entry (event_type, week_ending, payload, occurred_at, created_by)
    values (
      'RE',
      public.current_week_ending(),
      jsonb_build_object(
        'part', v_part,
        'qty', p_qty,
        'unique_code', v_unique_code,
        'print_type', p_print_type
      ),
      now(),
      auth.uid()
    );
  end if;
end;
$$;

alter table public.profiles enable row level security;
alter table public.parts_master enable row level security;
alter table public.locators enable row level security;
alter table public.items enable row level security;
alter table public.inventory_lot enable row level security;
alter table public.labels enable row level security;
alter table public.scan_pending enable row level security;
alter table public.trx_current enable row level security;
alter table public.out_prepare enable row level security;
alter table public.outbound_transactions enable row level security;
alter table public.item_relocations enable row level security;
alter table public.throw_allocation enable row level security;
alter table public.log_entry enable row level security;
alter table public.log_archive enable row level security;
alter table public.output_archive enable row level security;

drop policy if exists parts_master_read on public.parts_master;
create policy parts_master_read on public.parts_master
  for select to authenticated using (public.is_approved());

drop policy if exists parts_master_admin_write on public.parts_master;
create policy parts_master_admin_write on public.parts_master
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists inventory_lot_read on public.inventory_lot;
create policy inventory_lot_read on public.inventory_lot
  for select to authenticated using (public.is_approved());

drop policy if exists inventory_lot_insert on public.inventory_lot;
create policy inventory_lot_insert on public.inventory_lot
  for insert to authenticated with check (public.is_approved());

drop policy if exists inventory_lot_update on public.inventory_lot;
create policy inventory_lot_update on public.inventory_lot
  for update to authenticated using (public.is_approved()) with check (public.is_approved());

drop policy if exists labels_read on public.labels;
create policy labels_read on public.labels
  for select to authenticated using (public.is_approved());

drop policy if exists labels_admin_write on public.labels;
create policy labels_admin_write on public.labels
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists scan_pending_owner on public.scan_pending;
create policy scan_pending_owner on public.scan_pending
  for all to authenticated using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists trx_current_read on public.trx_current;
create policy trx_current_read on public.trx_current
  for select to authenticated using (public.is_approved());

drop policy if exists trx_current_admin_write on public.trx_current;
create policy trx_current_admin_write on public.trx_current
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists out_prepare_read on public.out_prepare;
create policy out_prepare_read on public.out_prepare
  for select to authenticated using (public.is_approved());

drop policy if exists throw_allocation_read on public.throw_allocation;
create policy throw_allocation_read on public.throw_allocation
  for select to authenticated using (public.is_approved());

drop policy if exists log_entry_read on public.log_entry;
create policy log_entry_read on public.log_entry
  for select to authenticated using (public.is_approved());

drop policy if exists log_archive_read on public.log_archive;
create policy log_archive_read on public.log_archive
  for select to authenticated using (public.is_approved());

drop policy if exists output_archive_read on public.output_archive;
create policy output_archive_read on public.output_archive
  for select to authenticated using (public.is_approved());

revoke all on public.parts_master, public.inventory_lot, public.labels, public.scan_pending,
  public.trx_current, public.out_prepare, public.throw_allocation, public.log_entry,
  public.log_archive, public.output_archive from anon;

grant select, insert, update, delete on public.parts_master to authenticated;
grant select, insert, update on public.inventory_lot to authenticated;
grant select, insert, update, delete on public.labels to authenticated;
grant select, insert, update, delete on public.scan_pending to authenticated;
grant select, insert, update, delete on public.trx_current to authenticated;
grant select on public.out_prepare to authenticated;
grant select on public.throw_allocation to authenticated;
grant select on public.log_entry to authenticated;
grant select on public.log_archive to authenticated;
grant select on public.output_archive to authenticated;

revoke all on function public.set_updated_at() from anon, public;
revoke all on function public.stamp_attribution() from anon, public;
revoke all on function public.current_week_ending() from anon, public;
revoke all on function public.create_scan_pending(text, text, integer, text, uuid, text, text, text, uuid) from anon, public;
revoke all on function public.submit_scan(uuid) from anon, public;

revoke all on function public.throw_lot(text, integer, text) from anon, public;
revoke all on function public.archive_week(date) from anon, public;
revoke all on function public.get_inventory_lots(text, text) from anon, public;
revoke all on function public.get_log_rows(date, date) from anon, public;
revoke all on function public.record_label(text, integer, text, text) from anon, public;

grant execute on function public.set_updated_at() to authenticated;
grant execute on function public.stamp_attribution() to authenticated;
grant execute on function public.current_week_ending() to authenticated;
grant execute on function public.create_scan_pending(text, text, integer, text, uuid, text, text, text, uuid) to authenticated;
grant execute on function public.submit_scan(uuid) to authenticated;

grant execute on function public.throw_lot(text, integer, text) to authenticated;
grant execute on function public.archive_week(date) to authenticated;
grant execute on function public.get_inventory_lots(text, text) to authenticated;
grant execute on function public.get_log_rows(date, date) to authenticated;
grant execute on function public.record_label(text, integer, text, text) to authenticated;

-- ------------------------------------------------------------
-- SOURCE: 009_drop_removed_sensitive_column.sql
-- ------------------------------------------------------------
alter table public.profiles drop column if exists removed_sensitive_column;

drop trigger if exists on_auth_user_created on auth.users;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, nik, role, approved)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'nik', ''), split_part(new.email, '@', 1)),
    'staff',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- SOURCE: 010_admin.sql (sanitized)
-- ------------------------------------------------------------
-- Bootstrap admin profile for an existing auth user only.
-- Does NOT create auth user or set any password.
do $$
declare
  v_id uuid;
begin
  delete from public.profiles where nik = 'ADMIN';

  select id into v_id
  from auth.users
  where lower(email) = 'admin@warehouse.local';

  if v_id is not null then
    insert into public.profiles (id, name, nik, role, approved)
    values (v_id, 'Admin', 'ADMIN', 'admin', true)
    on conflict (id) do update
       set name = excluded.name,
           nik = excluded.nik,
           role = excluded.role,
           approved = excluded.approved;
  end if;
end $$;

-- ------------------------------------------------------------
-- SOURCE: 011_inventory_log_pages.sql
-- ------------------------------------------------------------
create or replace function public.mark_item_throw(
  p_item_id uuid,
  p_note text default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_item public.items%rowtype;
  v_trx_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only admins can perform THROW';
  end if;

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
      'note', p_note
    ),
    now(),
    auth.uid()
  );

  return v_trx_id;
end;
$$;

revoke all on function public.mark_item_throw(uuid, text) from anon, public;
grant execute on function public.mark_item_throw(uuid, text) to authenticated;

create or replace function public.get_inventory_listing()
returns table (
  id uuid,
  locator text,
  part text,
  description text,
  qty integer,
  keterangan text,
  unique_code text,
  md_date date,
  is_manual boolean,
  created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    i.id,
    l.code,
    i.item_name,
    coalesce(nullif(trim(pm.description), ''), 'na'),
    i.qty,
    i.keterangan,
    i.unique_id,
    i.md_date,
    i.is_manual,
    i.created_at
  from public.items i
  left join public.locators l on l.id = i.locator_id
  left join public.parts_master pm on pm.part = i.item_name
  where public.is_approved()
    and i.deleted_at is null
    and upper(coalesce(i.keterangan, '')) not in ('OUT', 'THROW')
  order by i.created_at asc;
$$;

revoke all on function public.get_inventory_listing() from anon, public;
grant execute on function public.get_inventory_listing() to authenticated;
