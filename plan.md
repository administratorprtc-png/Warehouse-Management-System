# Plan: Keamanan Transaksi, Performa, dan Migrasi ke PostgreSQL + API Sendiri

> Status: rencana disimpan. **Belum ada perubahan kode / eksekusi.**
> Tujuan: aplikasi tetap konsisten (tidak ada data kelewat/double/mismatch) saat
> menerima banyak transaksi (`IN`, `OUT`, `MOVE`, `THROW`, `PRINT`) dan request
> secara bersamaan, tanpa mengubah flow yang sudah berjalan, lalu bermigrasi ke
> PostgreSQL sendiri + API Fastify (lepas Supabase/Vercel).

## 0. Keputusan yang sudah ditetapkan (locked)

| Topik | Keputusan |
|---|---|
| Prioritas | **Performa backend dulu** (Fase 1), baru security & fitur lain |
| Security | `security.md` tetap **terpisah** dari `plan.md` |
| Super-admin | Kelola data via **reset password + audit log** (tanpa lihat plaintext) |
| Aturan `unique_id` / pembuatan label | **JANGAN diubah sekarang**; rules baru menyusul |
| Guard unik `IN` (Fase 1.2) | **DITUNDA** sampai rules label baru ditetapkan |
| `.env` / secret | Diamankan **nanti**, setelah pindah ke PostgreSQL sendiri |
| `xlsx` | **Tidak** di-upgrade (kebutuhan fitur) |
| Password policy | Tetap minimal **6** karakter |
| Deploy | Setelah cloud + PostgreSQL sendiri, **lepas** Supabase/Vercel |
| Target akhir | PostgreSQL sendiri + API Fastify; lepas Supabase/Vercel |
| Auth pengganti | JWT + refresh token di cookie `HttpOnly`; argon2 (fallback bcrypt legacy) |
| Realtime | Polling dulu; SSE/WebSocket opsional setelah stabil |
| Data lama | Migrasi via `pg_dump` (default); fresh start jika disepakati |
| Hosting | VPS + Docker Compose + Nginx/Caddy TLS (default) |

> Semua di atas hanya **dicatat** dulu di dokumen ini; belum ada implementasi
> sampai ada instruksi lanjut.

---

## 1. Kesimpulan awal (aman atau tidak?)

- Untuk **ratusan user** dengan transaksi tersebar: cukup aman.
- Untuk **1000 user/transaksi yang benar-benar bersamaan**: **belum aman apa adanya**,
  terutama pada Supabase Free.
- Sumber masalah bukan "kurang `await`", tetapi:
  1. Tidak ada **idempotency** -> retry setelah timeout bisa membuat data dobel.
  2. Tidak ada **guard unik atomik** di server -> race duplikat `IN`/`OUT`.
  3. Query **O(n) / full-scan** -> lambat dan memicu timeout saat ramai.
  4. **Batas koneksi** pooler (Free) tidak muat 1000 request paralel.
  5. Realtime memicu **refetch storm** di halaman admin.

---

## 2. Temuan teknis (bukti di kode)

### Backend (Postgres / RPC)
- `IN` / `MOVE` per locator mengunci baris locator:
  `supabase/migrations/000_main_query_supabase.sql:3375`, `:2861`, `:3029`
  -> oversell kapasitas dicegah, tetapi **serial per locator**.
- `OUT` cek duplikat lalu potong stok tanpa lock/constraint:
  `000_main_query_supabase.sql:3581-3588` -> **race double-out** (stok bisa berkurang 2x).
- Unique `IN` tidak dijaga DB: index `uq_items_unique_id_active` di-drop (`:548`),
  cek hanya cek-lalu-insert (`:3384`) -> **label sama bisa masuk 2 locator**.
- Kapasitas dihitung dua kali dan O(n):
  trigger `enforce_item_capacity` (`:860`) + `locator_occupancy` (`:3391`, `:2870`, `:3055`).
- Lookup duplikat memakai `payload->>'unique_code'` tanpa index:
  `log_entry` hanya punya index week/type/time (`:1579`).
- Potensi deadlock `MOVE` dua arah A<->B: `relocate_item` (`:3029`, `:3038`, `:3104`).

### Frontend
- Submit `OUT` dan `IN` sudah **sekuensial/await**:
  `src/pages/user/DashboardPage.tsx:275`, `src/pages/user/LocatorPage.tsx:395`.
  Jadi menambah `await` bukan prioritas.
- Retry pending queue **tanpa penanda idempotensi**:
  `LocatorPage.tsx:390-423`. Manual item tidak punya unique code (`:374-384`)
  -> retry setelah timeout bisa **double**.
- `retryPendingScans` bisa terpanggil ganda (effect online `:175-179` + aksi user)
  dan belum ada lock `isRetryingRef`.
- `catch` apa pun dimasukkan ke `remainingQueue` (`:415-420`) -> error permanen
  (duplikat/kapasitas) di-retry terus.
- Update UI masih dominan **optimistic** (`LocatorPage.tsx:317`, `:365`, `:413`)
  tanpa rekonsiliasi -> berpotensi mismatch antar device.
- Realtime refetch per event: `AdminPage.tsx:145`, `LogOutputPage.tsx:123`
  -> badai refetch saat ramai.

> Catatan: nomor baris `000_main_query_supabase.sql` di atas adalah referensi
> historis; setelah migrasi M1, acuan pindah ke `000_main_query.sql`.

---

## 3. Prinsip agar tidak merusak flow

- **Aditif, bukan rewrite:** tambah parameter/endpoint baru di samping yang lama.
  Kontrak fungsi lama tetap jalan selama transisi.
- **Backend = sumber kebenaran.** Frontend tidak boleh jadi penjaga utama duplikat.
- **Idempotent by design:** setiap write membawa `request_id`; retry aman.
- **Satu operasi = satu transaksi DB.**
- **Realtime = sinyal invalidasi**, bukan trigger refetch penuh.
- **Uji paralel:** jalankan path lama & baru berdampingan di staging sebelum cutover.

---

## 4. Fase eksekusi

### Fase 1 - Backend: atomik + idempotent (PRIORITAS UTAMA)

> Catatan: Fase 1.2 (guard unik `IN`) **ditunda** karena aturan pembuatan
> `unique_id`/label akan berubah. Kerjakan 1.1, 1.3, 1.4, 1.5 lebih dulu.

Tujuan: menutup double/missing walau frontend retry, tanpa mengubah flow.

1. **Idempotency key**
   - Tambah `request_id uuid` + unique constraint pada tabel penanda
     (`scan_pending.client_ref`, dan guard OUT).
   - `scan_item` / `create_manual_item` / `submit_out_scan` menerima `p_request_id`.
   - Jika `request_id` sudah pernah diproses -> kembalikan hasil lama (tidak menulis lagi).
   - Default `null` agar kompatibel dengan pemanggil lama.

2. **Guard unik IN — DITUNDA (jangan diubah dulu)**
   - Aturan pembuatan `unique_id`/label akan berubah, jadi guard ini **belum**
     dikerjakan.
   - **Jangan** menambah/mengubah index, constraint, atau validasi apa pun yang
     menyentuh `unique_id` sampai rules label baru ditetapkan.
   - Rancangan lama (referensi nanti): partial unique index pada
     `items (upper(unique_id))` setelah dedupe data lama; tangkap unique
     violation jadi pesan ramah.

3. **Guard unik OUT**
   - Tabel `out_scan_guard(unique_code text primary key, trx_id uuid, created_at)`.
   - Di awal `submit_out_scan`: `INSERT ... ON CONFLICT DO NOTHING`; jika conflict
     -> transaksi sudah pernah OUT, kembalikan hasil lama / tolak dengan pesan jelas.
   - Alternatif: partial unique index pada `log_entry((payload->>'unique_code'))`
     `WHERE event_type='OUT'` (pilih salah satu, jangan dua-duanya).

4. **Kapasitas O(1)**
   - Tambah kolom `locators.used_capacity`, update atomik di bawah lock locator.
   - Hapus hitung ulang ganda; sediakan job rekonsiliasi (mis. tiap malam).
   - Trigger tetap sebagai pengaman terakhir.

5. **Urutan lock konsisten (anti-deadlock MOVE)**
   - Selalu lock locator id ascending, lalu item id ascending.

**Acceptance Fase 1**
- Submit `IN`/`OUT` dengan `request_id` sama 2x -> data hanya 1.
- Submit `OUT` label sama serentak 2 request -> stok hanya berkurang 1x.
- `MOVE` A<->B serentak tidak deadlock.
- p95 tulis tidak memburuk dibanding baseline.

### Fase 2 - Backend: performa & batch

1. **Index**
   - `log_entry ((payload->>'unique_code'))`, partial `WHERE event_type='OUT'`.
   - `trx_current (upper(unique_code))` (query pakai `upper()`).
   - ~~`items (upper(unique_id))` partial aktif~~ -> **DITUNDA** (ikut rules label).
   - `items(locator_id) INCLUDE (qty) WHERE status='in_storage' AND deleted_at IS NULL`.
2. **Batch endpoint** dengan hasil per-item:
   - `submit_scans(jsonb)` dan `submit_outs(jsonb)`; tiap item punya `request_id`.
   - Respons berisi status per key (sukses / gagal / duplikat) -> tidak ambigu.
   - `create_print_labels`: ganti `insert` per baris (`:2597-2657`) jadi
     `insert ... select jsonb_array_elements`.
3. **Read model**
   - Optimasi `get_locator_summary` (`:598`) dengan counter/index cover.
   - Pagination untuk daftar besar.

**Acceptance Fase 2**
- Tidak ada full-scan pada `log_entry` (cek `EXPLAIN`).
- 100 item submit dalam 1 round-trip (bukan 100).
- p95 baca/tulis turun terukur.

### Fase 3 - Frontend: outbox idempotent (tanpa ubah flow)

1. **`request_id` di tiap entry queue**
   - Dibuat sekali saat scan (`processScan`) dan disimpan di `PendingEntry` + localStorage.
   - Dipakai ulang saat `retryPendingScans` -> server bisa dedupe.
2. **Lock anti-retry ganda**
   - Tambah `isRetryingRef`; cegah `retryPendingScans` jalan bersamaan
     (effect online `:175-179` + aksi user).
3. **Klasifikasi error**
   - Permanen (validasi/duplikat/kapasitas) -> tampilkan, keluarkan dari retry.
   - Sementara (network/timeout/5xx) -> pertahankan di queue.
4. **Rekonsiliasi**
   - Setelah sukses, merge baris hasil server lalu refetch ter-throttle
     untuk mengoreksi drift optimistic.
5. **Idempotency untuk OUT**
   - Simpan `request_id` per item OUT; jangan resubmit item yang sudah sukses
     dalam sesi (perluas `submittedKeysRef` agar tahan reload bila perlu).

**Acceptance Fase 3**
- Matikan jaringan saat submit -> timeout -> nyalakan -> retry: tidak ada double.
- Dua tab/proses retry bersamaan -> tidak ada double.
- UI tetap menampilkan status "pending sync" yang akurat.

### Fase 4 - Display / realtime

1. Realtime jadi sinyal invalidasi ter-throttle (debounce lebih besar, filter server),
   atau polling interval untuk admin.
2. Pagination/limit untuk `items`, `log`, inventory.
3. Tampilkan status sinkronisasi (server vs outbox) dengan jelas.

**Acceptance Fase 4**
- Beban realtime tidak tumbuh linear dengan jumlah user.
- Daftar besar tetap responsif.

### Fase 5 - Load test & tuning

- k6/Artillery, campuran: IN 40%, OUT 30%, MOVE 15%, THROW 5%, PRINT 10%.
- Dua pola: tersebar di banyak locator vs terpusat di 1 locator.
- Ukur p95, error rate, koneksi, deadlock. Target: error < 1%, p95 < 1s.
- Tuning pool/timeout/autovacuum.

---

## 5. Migrasi ke PostgreSQL + API Sendiri

> Status: rencana, belum dieksekusi. Menggantikan catatan migrasi singkat sebelumnya.
> Mengikuti keputusan `security.md:28` dan catatan `plan.md` lama.

### 5.1 Arsitektur target

```text
Browser (React/Vite)
   │  same-origin HTTPS
   ▼
Nginx/Caddy
   ├── /        → static dist/
   └── /api/*   → Fastify API (Node 20 + pg + zod)
                        │
                        ▼
                 PostgreSQL 16 (RLS tetap aktif)
```

- Frontend tidak lagi bicara langsung ke database.
- API memakai `pg` Pool; PgBouncer opsional (transaction mode).
- Auth: JWT akses pendek + refresh token di cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- Realtime awal: polling; SSE opsional.
- Cetak label tetap `window.print()` di PC yang membuka web (tidak berubah).

### 5.2 Inventaris yang harus diganti

| Lapisan | Sekarang | Target | Bukti |
|---|---|---|---|
| Client DB | `@supabase/supabase-js` | `fetch` wrapper + API | `src/lib/supabase.ts:23` |
| Auth | `supabase.auth.*` | `/api/auth/*` | `src/contexts/AuthContext.tsx:93,107,159,218,252` |
| Data | 23 RPC + 8 tabel via `supabase` | endpoint API | `src/lib/api.ts:37-1047` |
| Realtime | 2 channel `postgres_changes` | polling/SSE | `AdminPage.tsx:145`, `LogOutputPage.tsx:128` |
| Config | `VITE_SUPABASE_*` | `VITE_API_URL` | `App.tsx:24`, `ConfigNoticePage.tsx` |
| Script user | Supabase Admin API | API admin / SQL | `scripts/create-users.mjs:85` |
| SQL | `000_main_query_supabase.sql` + plain | `000_main_query.sql` (kanonik) + migrasi API | `supabase/migrations/` |

Tidak ada penggunaan Storage, Edge Functions, atau `auth.admin` di runtime frontend.

### 5.3 Fase migrasi (M0-M6)

Fase 1-5 lama tetap berlaku (atomik, performa, outbox, realtime, load test).
Fase migrasi memakai prefix M agar tidak bentrok.

**M0 - Pengamanan & persiapan**
- Backup penuh Supabase (schema + data + `auth.users`).
- Rotasi service role key/anon key/password; repo privat; hapus `.env` dari tracking (`security.md` P0).
- Siapkan staging: PostgreSQL 16 + API + frontend.
- Acceptance: dump bisa direstore ke staging; tidak ada secret di repo.

**M1 - Database**
- Jadikan `supabase/migrations/000_main_query.sql` sebagai skema kanonik
  (sudah plain Postgres: `users`, `login`, `register`, `current_user_id`, RLS, seed).
- Tambah migrasi baru:
  - `auth_sessions` (refresh token hash, expiry, revoke, user agent/IP).
  - `login_attempts` (rate limit server-side).
  - `profiles.must_change_password` (reset password super-admin).
  - Role DB `wms_api` (LOGIN, least privilege) + grant `authenticated`.
- RLS dipertahankan sebagai lapisan kedua.
- Acceptance: fungsi/RPC plain berjalan; anon ditolak, unapproved ditolak, role matrix benar.
- **Status: selesai.** `001_api_auth.sql` diterapkan dan diuji di Postgres 16 lokal.
  Perbaikan: `stamp_attribution()` tidak lagi menulis `user_nik/user_name` ke
  `scan_pending` (kolom tidak ada); `created_by` tetap diisi.

**M2 - API server (Fastify + pg)**
- Struktur `server/`: `db.ts`, `auth/`, `routes/`, `schemas/`, `middleware/`.
- Wrapper transaksi per request:

  ```sql
  begin;
  set local role authenticated;
  select set_config('app.current_user_id', $1, true);
  -- query / rpc
  commit;
  ```

  Penting agar `current_user_id()`, RLS, dan trigger atribusi bekerja tanpa bocor antar request.
- Jangan memakai `public.login()` karena memakai `set_config(..., false)` (session-level);
  verifikasi password di API (pgcrypto/argon2).
- Endpoint:
  - Auth: `POST /api/auth/login|signup|logout|refresh`, `GET /api/auth/me`.
  - Resource: locators, items, profiles, parts-master, labels, outbound, relocations.
  - RPC allowlist: `POST /api/rpc/:fn` hanya untuk 23 fungsi yang dipakai frontend.
  - Admin: `PATCH/DELETE /api/admin/users`, `DELETE /api/admin/locators`.
- Authz middleware: approved + role matrix:
  - `staff`/`user-desktop`: scan IN/OUT/MOVE/THROW + baca data.
  - `admin`: area admin kecuali super-admin.
  - `super-admin`: semua.
  - `admin-pc`: hanya labels + print log.
- Rate limit login + account lockout di server.
- Error mapping: kapasitas penuh, duplikat, kredensial salah, belum approved, 401/403.
- Acceptance: integration test per endpoint; kontrak respons sama dengan `api.ts`; RLS aktif.
- **Status: implementasi selesai, smoke test lokal lulus.**
  - Sudah ada: `server/` (config, db, auth, routes, error mapping, RPC allowlist 23 fungsi).
  - Sudah diuji: login/refresh/logout/me, signup + approve, locator, item manual, scan
    pending→submit, outbound scan, labels print + status, throw + log raw, rate limit,
    role 403. Unit test: 9 lulus; `tsc --noEmit` lulus.
  - Sisa: integration test otomatis per endpoint; matriks `admin-pc` masih UI-only
    (hardening M6); endpoint bulk tambahan jika frontend membutuhkan.

**M3 - Frontend**
- Tambah `src/lib/http.ts` (base URL, credentials, error handling, 401 → logout).
- Rewrite isi `src/lib/api.ts`; nama fungsi, parameter, dan return type dipertahankan.
- Rewrite `AuthContext` dengan kontrak yang sama
  (`session`, `user`, `profile`, `signIn`, `signUp`, `signOut`, `refreshProfile`).
- Ganti realtime `AdminPage`/`LogOutputPage` dengan polling 10 detik + refresh saat tab aktif.
- Ganti `isSupabaseConfigured` → `isApiConfigured`; perbarui `ConfigNoticePage`.
- Hapus `@supabase/supabase-js`, `src/lib/supabase.ts`, mock di `src/__tests__/md.test.ts`.
- Update `vite.config.ts` (proxy `/api` saat dev), `.env.example`, dokumentasi.
- Acceptance: `npm run build`, `npm test`, login/scan/label/admin berjalan di staging.

**M4 - Migrasi data**
- Export dari Supabase via `pg_dump` koneksi langsung (port 5432), bukan pooler.
- Tabel publik: `profiles`, `locators`, `items`, `outbound_transactions`,
  `item_relocations`, `parts_master`, `inventory_lot`, `labels`, `scan_pending`,
  `trx_current`, `out_prepare`, `throw_allocation`, `log_entry`, `log_archive`,
  `output_archive`.
- `auth.users` → `public.users`: pertahankan `id`, `email`, `created_at`,
  `encrypted_password` → `password_hash` (bcrypt lama; verifikasi legacy lalu
  rehash argon2 saat login pertama).
- Urutan import mengikuti FK; nonaktifkan trigger atribusi selama import, lalu aktifkan.
- Verifikasi: jumlah baris per tabel, FK, sample checksum, smoke test UAT.
- Acceptance: data staging identik; tidak ada FK rusak; login user lama berhasil.

**M5 - Cutover**
- Deploy frontend + API + Postgres (default: satu VPS + Docker Compose + Nginx/Caddy TLS).
- Maintenance window singkat: freeze tulis Supabase → delta import → switch DNS/build.
- Snapshot DB sebelum cutover; simpan build lama + Supabase read-only untuk rollback.
- Acceptance: semua flow UAT lulus; monitoring error 0; rollback teruji.

**M6 - Hardening & load test**
- Cabut grant tulis langsung yang tidak perlu; semua tulis lewat RPC/endpoint tervalidasi
  (`security.md` P1).
- CSP + security header; rate limit; audit log reset password/force logout.
- Load test k6/Artillery sesuai Fase 5 (target error < 1%, p95 < 1s).
- Backup harian + retensi; monitoring/log aggregation.

### 5.4 File yang akan disentuh

Frontend: `src/lib/api.ts`, `src/contexts/AuthContext.tsx`, `src/App.tsx`,
`src/pages/admin/AdminPage.tsx`, `src/pages/admin/LogOutputPage.tsx`,
`src/pages/system/ConfigNoticePage.tsx`, `src/lib/auth.ts`, `src/lib/supabase.ts` (hapus),
`src/__tests__/md.test.ts`, `package.json`, `vite.config.ts`, `.env.example`.

Backend baru: `server/src/index.ts`, `server/src/db.ts`, `server/src/auth/*`,
`server/src/routes/*`, `server/src/middleware/*`, `server/src/schemas/*`,
`server/package.json`, `server/tsconfig.json`, test.

Database: `supabase/migrations/000_main_query.sql` (kanonik), migrasi baru
`001_api_auth.sql`, `002_api_hardening.sql`; rename folder `supabase/` → `db/`
setelah cutover.

Deploy/dokumen: `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `README.md`,
`PROJECT.md`, `security.md`, `plan.md`, `vercel.json` (dihapus/diganti).

### 5.5 Keamanan & operasional

- Secret di secret manager/env server; tidak ada service role di frontend.
- DB user least-privilege (`wms_api`); RLS tetap aktif.
- Cookie `HttpOnly` + `Secure` + `SameSite=Strict`; proteksi CSRF via Origin check.
- Rate limit/login lockout di server, bukan hanya localStorage.
- Backup harian + uji restore; monitoring error/latency; log audit aksi admin.
- Seed password default wajib diganti sebelum produksi.

### 5.6 Rollback

- Snapshot DB sebelum cutover; dump sebelum maintenance.
- Simpan build frontend lama dan Supabase read-only selama masa observasi.
- Rollback = kembalikan build + DNS ke Supabase, lalu restore snapshot jika perlu.
- Jangan hapus project Supabase sampai masa rollback selesai.

### 5.7 Keputusan yang perlu dikonfirmasi

1. Hosting: VPS + Docker Compose (disarankan) vs managed Postgres + API PaaS.
2. Data lama: migrasi semua data Supabase (disarankan) vs fresh install + reset akun.
3. Sesi auth: JWT + refresh di cookie HttpOnly (disarankan) vs opaque session token.
4. Realtime: polling dulu (disarankan) vs SSE sejak awal.
5. Password: argon2 + verifikasi bcrypt legacy (disarankan) vs tetap pgcrypto/bcrypt.

---

## 6. Yang sebaiknya dihindari

- `Promise.all` untuk operasi yang saling bergantung (IN->reload, MOVE->reload).
- Mengandalkan cek duplikat client (`findActiveItemByUnique`, `processScan:241`)
  sebagai pengaman utama.
- Mengganti arsitektur sekaligus; lakukan aditif + uji paralel.
- Membuat unique index tanpa dedupe data lama (migrasi bisa gagal).
- Mengubah aturan/constraint `unique_id` atau pembuatan label sebelum rules baru final.
- Memakai `public.login()` di API (session-level `set_config` bisa bocor antar request).
- Query DB di luar wrapper transaksi `SET LOCAL ROLE` + `set_config(..., true)`.
- Mengekspos service role/anon key ke frontend.
- Cutover tanpa dump/snapshot + verifikasi.
- Menghapus Supabase sebelum masa rollback selesai.

---

## 7. Definisi selesai (Definition of Done)

- [ ] `request_id` idempotent di semua write (IN, OUT, MOVE, THROW).
- [ ] Guard unik OUT aktif + pesan ramah.
- [ ] Guard unik IN **ditunda** sampai rules label baru (bukan bagian DoD sekarang).
- [ ] Kapasitas O(1) + rekonsiliasi.
- [ ] Index kunci + batch endpoint; tidak ada full-scan.
- [ ] Outbox frontend idempotent + lock retry + rekonsiliasi.
- [ ] Realtime ter-throttle + pagination.
- [ ] Load test 1000 VU campuran lulus SLO (error < 1%, p95 < 1s).
- [ ] Tidak ada `@supabase` / `VITE_SUPABASE_*` di frontend.
- [ ] API auth + authz matrix + rate limit server-side.
- [ ] RLS tetap aktif; satu request = satu transaksi.
- [ ] Data parity + UAT staging lulus.
- [ ] Realtime polling/SSE berjalan.
- [ ] Backup/restore + rollback teruji.
