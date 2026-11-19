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

-- Unique active unique_id globally
create unique index if not exists uq_items_unique_id_active
  on public.items (unique_id)
  where deleted_at is null;

-- Fast lookup by locator
create index if not exists idx_items_locator_id
  on public.items (locator_id);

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
