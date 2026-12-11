# Security Review & Plan

> Dokumen audit keamanan terpisah dari `plan.md`. Fokus: kerentanan saat ini,
> keputusan pemilik produk, dan rencana remediasi.
> Tanggal review: 2026-12-11

---

## 1. Ringkasan

- **SQL Injection: risiko rendah.** Tidak ada query dinamis (`EXECUTE format`,
  `quote_ident`, konkatenasi SQL) di fungsi database. Supabase/PostgREST
  memparameterisasi query. SQLi **bukan** risiko utama.
- **Risiko terbesar justru bukan SQLi**, melainkan:
  1. Secret (service role key & password) ter-commit di git.
  2. RLS mengizinkan user approved menulis tabel langsung (bypass RPC & log).
  3. Eskalasi role admin -> super-admin.

---

## 2. Keputusan pemilik produk (dicatat)

| Topik | Keputusan | Catatan keamanan |
|---|---|---|
| `.env` / secret | Diamankan **nanti**, setelah tersambung ke PostgreSQL sendiri | Risiko diterima sementara; repository harus privat sampai rotasi |
| `xlsx` | **Tidak** di-upgrade (kebutuhan fitur) | Risiko CVE diterima; mitigasi: batasi ukuran/asal file |
| Password policy | Tetap minimal **6** karakter | Risiko diterima; andalkan rate limit server |
| Deploy | Setelah pindah ke cloud + PostgreSQL sendiri, **tidak** pakai Supabase/Vercel lagi | API + auth sendiri wajib punya kontrol keamanan setara |
| Super-admin | Satu user non-developer yang bisa mengelola seluruh data tanpa akses DB/backend | Dibatasi lewat UI/API, bukan akses database |

---

## 3. Temuan

### KRITIS

**S1. Secret ter-commit di git**
- `.env` dan `.env.admin` ter-track (`git ls-files`), padahal `.gitignore`
  meng-comment barisnya (`.gitignore` bagian Environment files).
- `.env.admin` berisi `SUPABASE_SERVICE_ROLE_KEY` + `WAREHOUSE_PASSWORD`.
- Riwayat commit memuat versi lama ("update Supabase project credentials and API keys").
- **Dampak:** service role = bypass RLS, akses penuh DB. Harus dianggap sudah bocor.

**S2. Staff bisa menulis tabel langsung via REST (bypass RPC & log)**
- `items_approved_update` (`supabase/migrations/000_main_query_supabase.sql:349-355`):
  any approved user bisa UPDATE `qty`, `locator_id`, `status`, `unique_id`.
- `locators_approved_update` (`:328-337`).
- `inventory_lot_insert` / `inventory_lot_update` (`:2277-2282`).
- `outbound_transactions` / `item_relocations` insert (`:959-966`).
- **Dampak:** integritas stok dan audit trail bisa dimanipulasi user biasa,
  tanpa tercatat di `log_entry`.

### TINGGI

**S3. Eskalasi role admin -> super-admin**
- `admin_set_user` (`:4098-4154`) bisa dipanggil admin biasa dan mengizinkan
  penetapan `super-admin`.
- **Dampak:** batas super-admin tidak nyata; admin bisa membuat super-admin baru.

### SEDANG

- **S4. `xlsx@0.18.5`** punya CVE (prototype pollution CVE-2023-30533,
  ReDoS CVE-2024-22363). Dipakai mem-parsing file Excel unggahan.
- **S5. `dangerouslySetInnerHTML`** di `src/components/CrispQRCode.tsx:67`.
  Risiko XSS rendah (SVG dibuat library `qrcode`), tapi tetap sink berisiko.
- **S6. Token print agent** `VITE_PRINT_AGENT_TOKEN` ikut bundle browser
  (`src/lib/printAgent.ts:35`) -> bukan rahasia. Agent harus bind `127.0.0.1`
  + `ALLOWED_ORIGINS` ketat.
- **S7. Password lemah**: signup minimal 6 (`src/pages/auth/SignUpPage.tsx:27`),
  satu `WAREHOUSE_PASSWORD` untuk semua user provisioned; lockout login hanya
  di localStorage (`src/pages/auth/LoginPage.tsx`).
- **S8. Sesi di localStorage** (default Supabase persistSession).
- **S9. Belum ada security header/CSP** (`vercel.json` hanya rewrite SPA).
- **S10. Realtime**: semua user approved dapat subscribe perubahan
  `items`/`log_entry` (sesuai RLS; pastikan memang disengaja).

### RENDAH / BUKAN ISU

- Client-side route guard (`src/components/ProtectedRoute.tsx`) hanya UX;
  otorisasi nyata ada di RLS/RPC. Setelah pindah ke API sendiri, otorisasi
  wajib ditegakkan di server.
- Pesan error login sudah generik.

---

## 4. Kebijakan Super-Admin & Password (PENTING)

**Permintaan:** super-admin dapat melihat semua password user.

**Rekomendasi: JANGAN disimpan/ditampilkan sebagai plaintext.**
Alasannya:
- Password saat ini di-hash oleh Supabase Auth (bcrypt); plaintext tidak tersedia
  dan memang tidak boleh disimpan/di-reverse.
- Jika super-admin bisa melihat plaintext, berarti sistem harus menyimpan
  password secara reversible/terenkripsi -> satu kebocoran database = semua
  kredensial user bocor (termasuk yang dipakai di tempat lain).
- Ini melanggar prinsip least-privilege dan praktik keamanan standar, serta
  sulit dipertanggungjawabkan saat audit.

**Alternatif yang memenuhi tujuan bisnis** (non-developer tetap bisa "mengelola
semua" tanpa membuka DB/backend):
1. **Reset password oleh super-admin** (set password sementara + paksa ganti saat
   login pertama), tercatat di audit log.
2. **Force logout / revoke session** user tertentu.
3. **Suspend / nonaktifkan akun**.
4. **Impersonate/support mode** yang dibatasi, berbatas waktu, dan tercatat.
5. **Audit log** semua aksi super-admin.

Jadi kebutuhan "bisa manage seluruh data" tetap terpenuhi **tanpa** menyimpan
atau menampilkan password user.

> **Status: DIPUTUSKAN.** Super-admin **tidak** melihat plaintext. Diganti dengan
> **reset password + paksa ganti + audit log** (dan opsi force logout/suspend).
> Kebutuhan "bisa manage seluruh data" tetap terpenuhi tanpa menyimpan/menampilkan
> password user.

---

## 5. Rencana Remediasi

### P0 — Segera (sebelum hal lain)
1. **Rotasi** `SUPABASE_SERVICE_ROLE_KEY`, anon key, dan `WAREHOUSE_PASSWORD`.
2. Cek **log Supabase** untuk aktivitas mencurigakan.
3. Jadikan repo **privat** sampai secret dipindah.
4. (Saat migrasi) `git rm --cached .env .env.admin`, aktifkan `.gitignore`,
   lalu purge history (BFG / `git filter-repo`).

### P1 — Authorization
5. **Cabut grant tulis langsung** (`INSERT/UPDATE/DELETE`) untuk role
   `authenticated` pada `items`, `locators`, `inventory_lot`,
   `outbound_transactions`, `item_relocations`; sisakan `SELECT`.
   Semua tulis lewat RPC (frontend sudah memakai RPC).
6. Batasi penetapan `super-admin` hanya untuk `is_super_admin()`.
7. Implementasi **reset password + audit log** untuk super-admin
   (bukan menampilkan plaintext).

### P2 — Frontend & dependency
8. Tambah **CSP + security header** (`X-Frame-Options`,
   `X-Content-Type-Options`, `Referrer-Policy`).
9. Sanitasi SVG / hindari `dangerouslySetInnerHTML`.
10. Batasi ukuran & validasi file Excel yang diunggah (mitigasi `xlsx` CVE).
11. Perkuat rate limit login di server (bukan hanya localStorage).

### P3 — Saat migrasi ke API + PostgreSQL sendiri
12. Semua query **parameterized** (jangan string-concat), validasi input (zod).
13. Authz middleware: cek `approved` + `role` di setiap endpoint.
14. Rate limiting + account lockout server-side.
15. Sesi via cookie `httpOnly` + `Secure` + `SameSite` + proteksi CSRF.
16. DB user **least-privilege**; secret di secret manager (bukan di repo).
17. Idempotency + audit log untuk semua transaksi.

---

## 6. Checklist

- [ ] Secret dirotasi & repo privat (P0)
- [ ] Grant tulis langsung dicabut; semua tulis via RPC (P1)
- [ ] Super-admin hanya bisa reset password (bukan lihat plaintext) (P1)
- [ ] Role super-admin hanya bisa diberikan super-admin (P1)
- [ ] CSP + security header (P2)
- [ ] Validasi file Excel + batas ukuran (P2)
- [ ] API: parameterized query, authz, rate limit, cookie httpOnly (P3)
- [ ] Audit log super-admin (P3)
