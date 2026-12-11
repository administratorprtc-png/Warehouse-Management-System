# Plan: Menjaga Keamanan Transaksi & Request (Backend + Frontend)

> Status: rencana disimpan. **Belum ada perubahan kode / eksekusi.**
> Tujuan: aplikasi tetap konsisten (tidak ada data kelewat/double/mismatch) saat
> menerima banyak transaksi (`IN`, `OUT`, `MOVE`, `THROW`, `PRINT`) dan request
> secara bersamaan, tanpa mengubah flow yang sudah berjalan.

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

## 5. Catatan migrasi (Postgres cloud + API sendiri)

- Frontend saat ini bicara langsung ke Supabase (Auth + PostgREST + RPC + Realtime):
  `src/lib/supabase.ts`, `src/lib/api.ts`, `src/contexts/AuthContext.tsx`.
- Pindah ke Postgres cloud generik berarti perlu: **API server** (Fastify/Node + `pg`),
  **auth pengganti** (JWT + tabel users/argon2), **pooler** (PgBouncer transaction mode),
  dan **pengganti realtime** (SSE/WebSocket dari API).
- RLS tetap dipertahankan sebagai lapisan kedua; otorisasi utama pindah ke server.
- Migrasi data via `pg_dump`/restore + verifikasi jumlah baris per tabel.
- **Urutan aman:** selesaikan Fase 1-2 di DB sekarang (tetap berguna), lalu bangun API,
  lalu ganti data layer frontend, lalu load test.

---

## 6. Yang sebaiknya dihindari

- `Promise.all` untuk operasi yang saling bergantung (IN->reload, MOVE->reload).
- Mengandalkan cek duplikat client (`findActiveItemByUnique`, `processScan:241`)
  sebagai pengaman utama.
- Mengganti arsitektur sekaligus; lakukan aditif + uji paralel.
- Membuat unique index tanpa dedupe data lama (migrasi bisa gagal).
- Mengubah aturan/constraint `unique_id` atau pembuatan label sebelum rules baru final.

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
