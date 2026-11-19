# Locator List — Printec Warehouse Scan Helper

A mobile-first web app for warehouse teams to scan and track item locations using barcode/QR scanners.

## Table of Contents

1. [Setup](#setup)
2. [Environment Variables](#environment-variables)
3. [Supabase Manual Steps](#supabase-manual-steps)
4. [Running the App](#running-the-app)
5. [Access QR — Generate & Rotate](#access-qr--generate--rotate)
6. [Deploy to Vercel](#deploy-to-vercel)

---

## Setup

```bash
npm install
cp .env.example .env
# Fill in .env with real values
npm run dev
```

## Environment Variables

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon/public key (safe in frontend) |
| `VITE_SHARED_EMAIL` | Email of the shared warehouse user (see below) |

> **Never** put the `service_role` key in `.env` or any file that ships to the browser.

## Supabase Manual Steps

1. **Create a Supabase project** at [supabase.com](https://supabase.com).

2. **Run the migration**:
   - Go to **SQL Editor** → paste contents of `supabase/migrations/001_init.sql` → Run.

3. **Disable public sign-ups**:
   - Go to **Authentication → Providers → Email** → toggle **Enable Email Signup** OFF.

4. **Create the shared warehouse user**:
   - Go to **Authentication → Users** → **Add user**.
   - Email: whatever you put in `VITE_SHARED_EMAIL`.
   - Set a temporary password (it will be rotated by the QR generator script).
   - **Disable email confirmation** (Auth → Settings → Confirm email → OFF).

5. **Copy your project credentials** into `.env`:
   - `VITE_SUPABASE_URL` → Project Settings → API → Project URL
   - `VITE_SUPABASE_ANON_KEY` → Project Settings → API → `anon` public key

## Running the App

```bash
npm run dev       # development
npm run build     # production build
npm run preview   # preview production build locally
npm test          # run unit tests
```

## Access QR — Generate & Rotate

The warehouse access QR contains a secret that authenticates users. **It must be printed and placed inside the warehouse.**

### First-time setup

```bash
cp .env.admin.example .env.admin
# Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SHARED_EMAIL
node scripts/generate-access-qr.mjs
```

This will:
- Generate a new cryptographically random secret (≥32 bytes).
- Update the shared user's password in Supabase via the Admin API.
- Write `access-qr.png` — a printable QR label — to the project root.

### Rotation (when staff leave or QR is compromised)

Run the same command again:
```bash
node scripts/generate-access-qr.mjs
```

The old QR immediately stops working. Print the new `access-qr.png` and replace physical copies.

> `access-qr.png` and `.env.admin` are in `.gitignore` and must never be committed.

## Deploy to Vercel

1. Push the repo to GitHub/GitLab.
2. Import the project in [Vercel](https://vercel.com).
3. Set environment variables in Vercel project settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_SHARED_EMAIL`
4. Framework preset: **Vite**. Build command: `npm run build`. Output: `dist`.
5. Deploy.

> No server is needed — the app is fully static.
