-- Dummy print data.
--
-- Resets the printing source and seeds a small, deterministic list of part
-- numbers that are allowed to be printed as barcode labels.
--
-- `public.parts_master` is the barcode/print database: the Create Labels page
-- and the Update Data page both read from this table. A part that is not in
-- this table cannot be selected or printed.
--
-- Run this in the Supabase SQL Editor after the schema migrations.

begin;

-- 1. Clear existing print data (print log + printable part list).
--    Labels are deleted first because labels.part restricts deletion of
--    parts_master rows. Other tables reference parts_master with ON DELETE SET
--    NULL, so clearing parts_master is safe.
delete from public.labels;
delete from public.parts_master;

-- 2. Seed the printable part list (Part Number, Description, Quantity).
--    Quantity is the default quantity used on the Create Labels page.
insert into public.parts_master (part, description, qty, include)
values
  ('HCW15-JA10', 'Housing Compressor JA10', 500, true),
  ('HFV90-4399T', 'Valve Housing 4399T', 400, true),
  ('HBV03-RA10', 'Valve Body RA10', 300, true),
  ('HCN92-4B10', 'Connector Nut 4B10', 1000, true),
  ('HCK68-4B10', 'Collar Kit 4B10', 250, true),
  ('BRG11024', 'Bearing Set 11024', 600, true),
  ('HGR09-MA10', 'Gear Ring MA10', 450, true),
  ('GJL61-RA10', 'Joint Lever RA10', 350, true),
  ('HCW15-JA20', 'Housing Compressor JA20', 500, true),
  ('HFV90-4400T', 'Valve Housing 4400T', 400, true),
  ('MTV20-BB01', 'Motor Valve BB01', 200, true),
  ('SNS45-TT10', 'Sensor TT10', 750, true)
on conflict (part) do update
  set description = excluded.description,
      qty = excluded.qty,
      include = excluded.include,
      updated_at = now();

commit;

-- Verification: only these parts can be selected on the Create Labels page.
select part, description, qty
from public.parts_master
order by part;
