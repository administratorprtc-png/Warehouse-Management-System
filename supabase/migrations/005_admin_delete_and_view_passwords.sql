-- ============================================================
-- Migration: 005_admin_delete_and_view_passwords.sql
-- 1. Store raw_password in profiles so Admin can view user passwords
-- 2. admin_delete_user RPC function so Admin can delete users
-- ============================================================

-- ─── 1. Add raw_password to profiles ──────────────────────────

alter table public.profiles add column if not exists raw_password text;

-- Update handle_new_user trigger to save raw_password from signup metadata
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, nik, role, approved, raw_password)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'nik', ''), split_part(new.email, '@', 1)),
    'staff',
    false,
    new.raw_user_meta_data ->> 'raw_password'
  )
  on conflict (id) do update
  set raw_password = coalesce(excluded.raw_password, public.profiles.raw_password);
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
    raise exception 'Hanya admin yang berwenang menghapus pengguna';
  end if;

  if target_user_id = auth.uid() then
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

  -- Delete from auth.users (cascades to profiles)
  delete from auth.users where id = target_user_id;

  -- Ensure row is deleted from profiles
  delete from public.profiles where id = target_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from anon, public;
grant execute on function public.admin_delete_user(uuid) to authenticated;
