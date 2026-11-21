-- ─────────────────────────────────────────────────────────────
-- 004_manual_items_and_md.sql
-- Manual items have no unique_id. Expiry is derived from an explicit
-- md_date (manual input) or an embedded MMDD suffix (scanned items).
-- ─────────────────────────────────────────────────────────────

alter table public.items alter column unique_id drop not null;
alter table public.items add column if not exists is_manual boolean not null default false;
alter table public.items add column if not exists md_date date;

drop index if exists public.uq_items_unique_id_active;
create unique index uq_items_unique_id_active
  on public.items (unique_id)
  where deleted_at is null and unique_id is not null;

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
  manual_count   bigint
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
    ) as manual_count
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
