# Project Specification & Progress Log: "Locator List" (Printec)

A mobile-first warehouse scanning web application for rugged Android handhelds (Zebra TC26, etc. with hardware keyboard-wedge barcode scanners) and smartphone cameras.

---

## 1. Tech Stack & Environment

- **Frontend**: Vite 5 + React 18 + TypeScript + Tailwind CSS (proper PostCSS build) + React Router v6
- **Database & Auth**: Supabase (PostgreSQL with Row Level Security, RPC for aggregated summaries, one auth user per staff member via name + NIK + shared password)
- **Scanning**:
  - Hardware keyboard-wedge barcode scanner (Enter-terminated, debounce-protected)
  - Camera scanning via `html5-qrcode`
  - Web Audio API synthesizer for instant warehouse acoustic feedback (success chime, duplicate double buzz, error tone)
- **QR Generation**: `qrcode` (npm)
- **Export**: `xlsx` (SheetJS)
- **Testing**: `vitest`
- **Deployment Target**: Vercel (static single-page app via `vercel.json`)

---

## 2. Directory Structure

```
├── .env.example              # Template for public frontend environment variables
├── .env.admin.example        # Template for admin script credentials (never committed)
├── admin.json                # NIKs allowed to open /admin (bundled at build time)
├── .gitignore                # Excludes node_modules, dist, .env, .env.admin, access-qr.png
├── vercel.json               # SPA routing rewrite rule
├── vite.config.ts            # Vite configuration with manual code splitting chunks
├── tailwind.config.js        # Design tokens: Inter, JetBrains Mono, Material Symbols, Printec colors
├── package.json              # Project scripts and dependencies
├── README.md                 # Setup, credentials, rotation guide, Vercel instructions
├── PROJECT.md                # This comprehensive architecture & progress document
├── supabase/
│   └── migrations/
│       ├── 001_init.sql      # Database schema, indexes, RPC function, RLS policies
│       └── 002_multi_user.sql # Adds user_nik / user_name attribution columns to items
├── scripts/
│   ├── create-users.mjs      # Local admin script: provisions auth users from users.json
│   └── users.json            # Example user list (name, NIK, role)
└── src/
    ├── __tests__/
    │   ├── parser.test.ts    # 17 unit tests for barcode/scan parsing & locator normalization
    │   └── qrRoundtrip.test.ts # Roundtrip encoding & decoding validation tests
    ├── components/
    │   ├── AddLocatorModal.tsx # Bottom sheet modal for adding new shelf locators
    │   ├── EditQtyModal.tsx  # Modal to adjust item quantity (integer >= 0)
    │   ├── PrintecLogo.tsx   # Printec visual brand logo
    │   └── ProtectedRoute.tsx # Route guard: auth + optional admin NIK check
    ├── contexts/
    │   └── AuthContext.tsx   # React context: session, user profile, signIn, signOut
    ├── hooks/
    │   └── useOnlineStatus.ts # Real-time online/offline network indicator
    ├── lib/
    │   ├── auth.ts           # NIK/name normalization, NIK-derived email, admin NIK list
    │   ├── api.ts            # Centralized typed data-access layer (all Supabase calls)
    │   ├── audio.ts          # Synthesized Web Audio API cues (success, duplicate, error)
    │   ├── database.types.ts # TypeScript database schema types
    │   ├── exportExcel.ts    # SheetJS Excel exporter (.xlsx with formatted date)
    │   ├── parser.ts         # Item scan string regex parser & locator code normalizer
    │   └── supabase.ts       # Supabase client initializer
    ├── pages/
    │   ├── HomePage.tsx      # Main locator list, search, quick-scan, FAB, export
    │   ├── LocatorPage.tsx   # Item scanner, continuous wedge input, pending queue, soft delete
    │   ├── LoginPage.tsx     # /masuk name + NIK + password form, rate limit lockout
    │   ├── SignUpPage.tsx    # /daftar self-registration with own password
    │   └── QRPage.tsx        # 50x30mm thermal label QR generator & print preview
    ├── App.tsx               # Route definitions
    ├── index.css             # Tailwind base + @media print thermal label styles
    └── main.tsx              # React DOM entry point
```

---

## 3. Data Model & Supabase Setup

Defined in `supabase/migrations/001_init.sql`:

1. **`locators` table**:
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `code`: `text not null` (uppercase, trimmed)
   - `description`: `text`
   - `created_at`, `updated_at`, `deleted_at`: `timestamptz`
   - Partial unique index: `uq_locators_code_active` on `code` WHERE `deleted_at IS NULL`

2. **`items` table**:
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `locator_id`: `uuid not null references locators(id) on delete cascade`
   - `item_name`: `text not null`
   - `qty`: `integer not null check (qty >= 0)`
   - `unique_id`: `text not null` (globally unique across all locators)
   - `created_at`, `updated_at`, `deleted_at`: `timestamptz`
   - Partial unique index: `uq_items_unique_id_active` on `unique_id` WHERE `deleted_at IS NULL`
   - Index: `idx_items_locator_id` on `locator_id`

3. **`get_locator_summary()` RPC**:
   - Computes server-side aggregates per active locator: `item_count`, `total_qty`, `last_item_name`, `last_updated`.

4. **Row Level Security (RLS)**:
   - Enabled on `locators` and `items`.
   - Access restricted to `authenticated` role only.
   - Deletion is soft delete (`deleted_at = now()`), allowing 5-second undo.
   - RPC execution revoked from `anon` and granted to `authenticated`.
   - Supabase Auth: **Enable Email Signup** ON, **Confirm email** OFF so `/daftar` can create and immediately sign in users.

---

## 4. Multi-User Login & Sign-Up Flow (`/masuk`, `/daftar`)

- **Account Model**: One Supabase Auth user per staff member. Internal email is `<NIK>@<VITE_AUTH_EMAIL_DOMAIN>`; `user_metadata` stores the real name, NIK, and role.
- **Passwords**: New users register at `/daftar` with their own password. Pre-provisioned accounts from `users.json` use the shared password (`WAREHOUSE_PASSWORD` in `.env.admin`), which is never bundled into the frontend.
- **Form**: Staff enter **Nama**, **NIK (ID)**, **Password**. Barcode/QR login and the admin barcode have been removed.
- **Validation**: `signInWithPassword` is called with the NIK-derived email; the returned `user_metadata.name` / `.nik` must match the form values, otherwise the session is signed out.
- **Admin Gate**: NIKs listed in `admin.json` get `isAdmin: true`, an Admin Database button, and access to `/admin`. All other authenticated users are redirected to `/`.
- **Rate Limiting**: After 5 failed attempts, the UI locks for 60 seconds with an active countdown.
- **Attribution**: Each scan writes `user_nik` and `user_name` onto the item; offline queue entries carry the same attribution until they are sent.

---

## 5. Item Scan Parsing Rules

- **Format**: `{item_name}.{qty}.{unique_id}`
- **Example**: `JRY61-MA10.500.NER-WH26102300280084`
- **Regex**: `/^(.+)\.(\d+)\.([^.]+)$/`
  - Parses from the right so `item_name` can contain periods (e.g. `PCB.REV.3.2`).
  - Cleans `\r\n\0` appended by hardware scanners.
  - Invalid format shows `"Format scan tidak dikenali"` with the raw scanned string preserved.

---

## 6. Offline Pending Queue & Data Resiliency

When scanning inside a locator folder (`/lokator/:id`):
- If network drops or server is unreachable, scans are **never dropped**.
- Saved to `localStorage` under `locator_pending_${locatorId}`.
- Displayed in a visible `"Menunggu kirim (X item)"` banner with a `"Kirim Sekarang"` retry button.

---

## 7. 50x30mm Thermal Label Printing

- Path: `/lokator/:id/qr`
- QR payload format: `{item_name}.{qty}.{unique_id}` (exact original format).
- `@media print` CSS formatted for 50mm x 30mm standard label rolls (one label per page, `page-break-after: always`).
- Browser's `window.print()` allows direct printing to thermal printers or "Save as PDF".

---

## 8. Delivery Phases Status

| Phase | Description | Status |
|---|---|---|
| **Phase 1** | Scaffold, Tailwind tokens, routing, Supabase client, migration SQL | ✅ Completed |
| **Phase 2** | `/masuk` login flow + route protection | ✅ Completed |
| **Phase 3** | Home (Daftar Lokator) + Add Locator bottom sheet + Excel export | ✅ Completed |
| **Phase 4** | Locator Folder (scan bar, parser tests, duplicates, edit qty, soft delete/undo, pending queue) | ✅ Completed |
| **Phase 5** | QR Generator + print CSS (50x30mm) + Excel export per folder | ✅ Completed |
| **Phase 6** | Build verification, security audit, Vercel readiness | ✅ Completed |
| **Phase 7** | Multi-user name + NIK login, admin NIK gate, per-user scan attribution, `create-users.mjs` | ✅ Completed |

---

## 9. Acceptance Checklist Verification

- [x] **Route Protection**: Opening `/` without an active session redirects to `/masuk`. Unauthenticated anon requests to tables return no rows due to RLS.
- [x] **Login Validation**: `/masuk` accepts only name + NIK + password; a mismatch with account metadata is rejected and the session is cleared.
- [x] **Duplicate Detection**: Scanning `JRY61-MA10.500.NER-WH26102300280084` creates a row. Scanning it again shows the red duplicate banner `"Sudah di-scan!"` specifying the locator holding it.
- [x] **QR Roundtrip Fidelity**: Unit tests in `src/__tests__/qrRoundtrip.test.ts` confirm generated QR payloads decode back to the exact original scan string.
- [x] **Excel Export**: SheetJS exports `.xlsx` with columns: `Lokator`, `Nama Item`, `Qty`, `Unique ID`, `NIK`, `Nama User`, `Waktu Scan`.
- [x] **No Secrets in Bundle**: Production build (`dist/`) grepped; no service_role keys or access secrets exist in client code.
- [x] **Continuous Hardware Scanning**: Inputs remain auto-focused with Enter submission.

---

## 10. How to Run & Deploy

### Run Locally
```bash
npm install
npm test          # 19 passing unit tests
npm run build     # Production build to dist/
npm run preview   # Preview built app locally
```

### Deploy to Vercel
1. Push code to GitHub repository.
2. Link repository in Vercel.
3. Add Environment Variables in Vercel Dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_AUTH_EMAIL_DOMAIN`
4. Deploy! `vercel.json` already contains SPA fallback rewrite rule.
