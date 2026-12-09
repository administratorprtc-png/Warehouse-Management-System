-- Migration: 016_user_desktop_role.sql
-- Adds a third role, `user-desktop`, for warehouse users who input data with a
-- hardware hand scanner instead of the phone camera.
--
-- Roles:
--   staff         -> regular user (camera input)
--   user-desktop  -> desktop user (hand scanner input)
--   admin         -> administrator
--
-- UI-only capability differences for `user-desktop` are enforced in the app.
-- This migration only makes the new role value valid.

-- 1. Allow the new role on profiles.role
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('staff', 'admin', 'user-desktop'));

-- 2. Let admins assign the new role through admin_set_user.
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

  if role not in ('staff', 'admin', 'user-desktop') then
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

revoke all on function public.admin_set_user(uuid, boolean, text) from anon, public;
grant execute on function public.admin_set_user(uuid, boolean, text) to authenticated;
