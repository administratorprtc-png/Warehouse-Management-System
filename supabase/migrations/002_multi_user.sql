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
