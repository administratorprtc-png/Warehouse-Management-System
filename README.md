# Locator List — Printec Warehouse Scan Helper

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
| `VITE_AUTH_EMAIL_DOMAIN` | Domain used to build each user's internal auth email from NIK, e.g. `warehouse.local` |

### `.env.admin` (local only, never shipped)

| Variable | Description |
|---|---|
| `SUPABASE_URL` | Same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key — **never** put this in `.env` |
| `WAREHOUSE_PASSWORD` | The one shared password for every user |
| `AUTH_EMAIL_DOMAIN` | Must be identical to `VITE_AUTH_EMAIL_DOMAIN` |

> The shared password is only used by the provisioning script and is never bundled into the frontend. Self-registered users choose their own password.

### `admin.json` (bundled with the app)

NIKs listed here can open `/admin`. This replaces the old `VITE_ADMIN_NIK` variable, so no Vercel env var is needed for admins.

```json
["MG057"]
```

## Supabase Manual Steps

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run `supabase/migrations/001_init.sql`, then `supabase/migrations/002_multi_user.sql`.
3. **Authentication → Providers → Email**: turn **Enable Email Signup** ON so `/daftar` can create accounts.
4. **Authentication → Settings**: turn **Confirm email** OFF so new users are signed in immediately.
5. Copy Project URL and anon public key into `.env` (**Project Settings → API**).

## Create User Accounts

New employees register themselves at `/daftar` with their own password — no `users.json` edit or redeploy needed. Their NIK-derived email is `<NIK>@<AUTH_EMAIL_DOMAIN>`, and name/NIK are saved in `user_metadata`. Admin rights still come only from `admin.json`.

Bulk provisioning with the shared password is optional:

1. Fill in `users.json` in the project root (see `scripts/users.json` for a multi-user example), one entry per person:

```json
[
  { "name": "Dani", "nik": "1234567890123456", "role": "admin" },
  { "name": "Budi", "nik": "9876543210987654", "role": "user" }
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
- `/daftar` (linked from `/masuk`) lets anyone create an account with their own password; the entered name must match the NIK saved at registration.
- Supabase signs in with the NIK-derived email; pre-provisioned users use the shared password, self-registered users use their own.
- Put admin NIKs in `admin.json`. Admin users get an **Admin Database** button on the home screen; non-admins are redirected away from `/admin`.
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
3. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_AUTH_EMAIL_DOMAIN` in Vercel project settings. Admin NIKs come from the committed `admin.json`.
4. Framework preset: **Vite**. Build command: `npm run build`. Output: `dist`.
5. Deploy. No server is needed — the app is fully static.
