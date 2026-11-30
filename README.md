# Warehouse Management System — Printec

A mobile-first web app for warehouse teams to scan and track item locations. Each staff member has their own account (name + NIK) and shares one common password.

## Table of Contents

1. [Setup](#setup)
2. [Environment Variables](#environment-variables)
3. [Supabase Manual Steps](#supabase-manual-steps)
4. [Create User Accounts](#create-user-accounts)
5. [Login & Roles](#login--roles)
6. [Running the App](#running-the-app)
7. [Deploy to Vercel](#deploy-to-vercel)

---

## Setup

```bash
npm install
cp .env.example .env
cp .env.admin.example .env.admin
# Fill in both env files, then create users.json
npm run dev
```

## Environment Variables

### `.env` (shipped to the browser)

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon/public key (safe in frontend) |
| `VITE_AUTH_EMAIL_DOMAIN` | Domain untuk email internal `<NIK>@domain` yang dibuat otomatis Supabase Auth; tidak diminta ke user, e.g. `warehouse.local` |

### `.env.admin` (local only, never shipped)

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key — **never** put this in `.env` |
| `WAREHOUSE_PASSWORD` | The one shared password for every user |
| `AUTH_EMAIL_DOMAIN` | Harus sama dengan `VITE_AUTH_EMAIL_DOMAIN` untuk email internal dari NIK |

> The shared password is only used by the provisioning script and is never bundled into the frontend. Self-registered users choose their own password.

### Access control (database-authoritative)

There is no `admin.json` and no frontend admin check. `000_main_query_supabase.sql` creates a `profiles` table; `approved` and `role` there are the only source of truth.

- Accounts provisioned by `scripts/create-users.mjs` already have `role` in their auth metadata, so the migration backfills them as **approved** (`MG057` becomes admin). They do **not** wait for approval.
- Only accounts created at `/daftar` start `approved = false` and need approval at `/admin/pengguna`.

If an admin account was created via `/daftar` instead of the script, bootstrap it manually once:

```sql
update public.profiles set role = 'admin', approved = true where nik = 'MG057';
```

## Supabase Manual Steps

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run `supabase/migrations/000_main_query_supabase.sql` once on the empty project (covers 001–011). For plain PostgreSQL use `supabase/migrations/000_main_query.sql`. `dataDummy.sql` is optional demo data only.
3. **Authentication → Providers → Email**: turn **Enable Email Signup** ON so `/daftar` can create accounts.
4. **Authentication → Settings**: turn **Confirm email** OFF so new users are signed in immediately.
5. Copy Project URL and anon public key into `.env` (**Project Settings → API**).

> Jika login/signup menampilkan **email rate limit exceeded**: cek **Authentication → Logs** di Supabase. Password login memakai `/auth/v1/token` (limit IP, 30/5 menit) dan tidak mengirim email; error email biasanya berasal dari `/signup`, `/recover`, atau `/resend` saat **Confirm email** masih ON. Matikan Confirm email, tunggu ±1 jam untuk kuota built-in (2 email/jam), atau pasang custom SMTP lalu naikkan **Authentication → Rate Limits → Email**. Aplikasi kini menampilkan pesan lokal dan cooldown 5 menit otomatis saat limit terkena.

## Create User Accounts

New employees register themselves at `/daftar` with **name, NIK, and password** — no email field, `users.json`, or redeploy needed. Supabase Auth still stores a hidden internal email `<NIK>@<AUTH_EMAIL_DOMAIN>`; no real inbox is needed when **Confirm email** is OFF. The signup trigger creates a `profiles` row with `approved = false`, `role = 'staff'`. An admin must approve them at `/admin/pengguna` before the app shows any data. Admin rights come only from the database.

Bulk provisioning with the shared password is optional:

1. Fill in `users.json` in the project root (see `scripts/users.json` for a multi-user example), one entry per person:

```json
[
  { "name": "Dani", "nik": "MG057", "role": "admin" },
  { "name": "Budi", "nik": "STAFF02", "role": "user" }
]
```

2. Run:

```bash
node scripts/create-users.mjs
```

The script creates (or updates) one Supabase Auth user per NIK with the shared password from `.env.admin`.

Re-run after editing `users.json` or rotating `WAREHOUSE_PASSWORD` — existing users are updated, not duplicated.

## Login & Roles

- `/masuk` shows a plain form: **Nama**, **NIK (ID)**, **Password**. Barcode/QR login has been removed.
- `/daftar` (linked from `/masuk`) lets anyone create an account with their own password. Until an admin approves it, the app shows only **Menunggu persetujuan admin** and the API returns no data.
- Supabase signs in with the NIK-derived email; pre-provisioned users use the shared password, self-registered users use their own.
- Role/approval live in `public.profiles`, not in `user_metadata` or a bundled file. `/admin/pengguna` is admins-only and can approve/revoke access and promote/demote staff (never the last admin, never yourself).
- Admin users get an **Admin Database** button; admin accounts cannot open the scan page `/lokator/:id` (server RLS also blocks admin inserts). Scan attribution is written by a database trigger from `profiles`, not from the client.
- `/admin` is read-only per locator: pick a locator and only its items load, with the selection persisted in `?lokator=<id>`. Admins can soft-delete a locator (and its items) via an RPC, collapse the sidebar, and open `/admin/table-data` for a 10-column filterable view matching the Excel export (`Part, Qty, Unique, Locator, Time, Keterangan, MD, Status, NIK, Nama User`).
- Scanning an existing `unique_id` in the same locator still throws duplicate (`23505`), while scanning it in a different locator atomically moves it via `scan_item` RPC and sets `keterangan = 'MOVE dari [lama] ke [baru]'`. Dispatch (`dispatch_item`) overwrites `keterangan = 'OUT'`.
- A shared left profile drawer is available from every protected page header; it shows name/NIK/role/status and links to Beranda, admin pages, and Keluar.
- Every scanned item stores `user_nik` and `user_name`, shown in the item list and included in Excel exports.
- After 5 failed logins the form locks for 60 seconds.

## Running the App

```bash
npm run dev       # development
npm run build     # production build
npm run preview   # preview production build locally
npm test          # run unit tests
```

## Deploy to Vercel

1. Push the repo to GitHub/GitLab.
2. Import the project in Vercel.
3. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_AUTH_EMAIL_DOMAIN` in Vercel project settings. The domain is only used to build Supabase Auth's internal email from NIK; users still sign up/sign in with name, NIK, and password. Roles/approvals live in Supabase, so no redeploy is needed to approve a user.
4. Framework preset: **Vite**. Build command: `npm run build`. Output: `dist`.
5. Deploy. No server is needed — the app is fully static.

## Access-control verification checklist

Run after `000_main_query_supabase.sql` is applied. This workspace has no SQL/DB CLI, so these are manual checks against the real project:

1. Log in as `MG057`. It must go straight to the app/admin (no approval screen), because it was provisioned with `role` metadata.
2. Register a new account at `/daftar`. It must land on **Menunggu persetujuan admin**, and its token must return `[]` from `/rest/v1/locators?select=id` and `/rest/v1/items?select=id`; an `insert` must fail with a policy error.
3. Approve that account from `/admin/pengguna`. It must then see the app and be able to scan.
4. As an approved staff account, call `admin_set_user` / `admin_delete_locator` via the API — both must fail with the Indonesian admin-only error. Direct `update ... set deleted_at = now()` on a locator must also fail for staff.
5. Edit your own `user_metadata` (name/NIK/role) and reload — nothing grants admin or data access; only `profiles.role` / `profiles.approved` matter.
6. Promote a second admin, then demote/revoke one of them. The last remaining admin cannot be demoted, and an admin cannot change their own row from `/admin/pengguna`.
7. Delete a locator from `/admin`; re-scan one of its old `unique_id` values into another locator — the insert must succeed because `admin_delete_locator` soft-deleted its items too.
