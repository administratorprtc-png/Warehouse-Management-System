-- BOM seed.
-- parts_master is the BOM: part number, description, and template quantity.
-- Every known stock part should have an entry before labels can be printed.

alter table public.parts_master alter column qty set default 500;

insert into public.parts_master (part, description, qty)
values
  ('HCW15-JA10', 'Housing Compressor JA10', 500),
  ('HFV90-4399T', 'Valve Housing 4399T', 500),
  ('HBV03-RA10', 'Valve Body RA10', 500),
  ('HCN92-4B10', 'Connector Nut 4B10', 500),
  ('HCK68-4B10', 'Collar Kit 4B10', 500),
  ('BRG11024', 'Bearing Set 11024', 500),
  ('HGR09-MA10', 'Gear Ring MA10', 500),
  ('GJL61-RA10', 'Joint Lever RA10', 500)
on conflict (part) do nothing;

with candidates as (
  select upper(trim(item_name)) as part
  from public.items
  where deleted_at is null
  union
  select upper(trim(coalesce(part, item_name))) as part
  from public.inventory_lot
  where deleted_at is null
)
insert into public.parts_master (part, description, qty)
select candidates.part, 'na', 500
from candidates
where candidates.part <> ''
  and not exists (
    select 1 from public.parts_master pm where pm.part = candidates.part
  )
on conflict (part) do nothing;

update public.parts_master
set qty = 500
where qty is null or qty <= 0;
