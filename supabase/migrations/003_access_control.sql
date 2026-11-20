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
    raise exception 'Anda tidak bisa mengubah role, persetujuan, atau NIK sendiri';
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
    raise exception 'Hanya admin yang bisa mengubah pengguna';
  end if;

  if user_id = auth.uid() then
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
    raise exception 'Profil pengguna tidak ditemukan';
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
