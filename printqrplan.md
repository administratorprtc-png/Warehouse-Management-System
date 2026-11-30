# Print QR / Thermal Label — Plan Implementasi Web

## 1. Tujuan

- Menggantikan alur cetak label QR Excel/VBA (`Print_Thermal`, `Print_A4`) ke web app `D:\Magang\WE 21 11`.
- UX familiar seperti Excel: user bisa memilih **banyak item**, memasukkan ke daftar/queue, lalu cetak banyak label sekaligus.
- Tombol **Cetak Label** harus berfungsi nyata (saat ini `handlePrint` kosong).
- Hanya item dari database whitelist (`parts_master`) yang bisa dipilih/dicetak; item di luar master ditolak.
- Cetak diarahkan langsung ke printer thermal (bukan hanya browser print/PDF sebagai target akhir).

## 2. Konfirmasi User (keputusan terkunci)

| # | Keputusan | Status |
|---|---|---|
| 1 | Buat dokumen plan | Disetujui |
| 2 | Format Unique | **Ikuti format Excel lama**: `CompName + (Val(Format(Now,"yymmddhhmmss")) + Val(Format(Timer-Int(Timer),"#0.00"))) * 100`, dengan `CompName = Right(Environ("computername"),6)` |
| 3 | Semantik copies/RE | **Ikuti Excel**: setiap copy loop membuat Unique baru + QR baru; RE/recreate mengikuti perilaku Excel (`print_mode=recreate` insert `Trx_Current` dengan locator `RE`) |
| 4 | Target cetak | **Langsung ke printer thermal**; ukuran/layout ambil dari sumber VBA/Excel karena ukuran fisik belum dikonfirmasi |

> Catatan: gambar `Print thermal.png`, `Qr image from Excel.png`, `Database Untuk Qr.png` tidak bisa dianalisis langsung oleh model ini. Layout visual yang hanya ada di gambar perlu dikonfirmasi dari `qr.md`, VBA, dan verifikasi manual user.

## 3. Referensi Sumber

### 3.1 Excel/VBA (perilaku lama yang harus dipetakan)

| Aspek | Detail | Ref |
|---|---|---|
| Entry thermal | `Print_Thermal()`; guard `Range("print_count")=0`; unprotect; paksa kalkulasi auto; `ScreenUpdating=False` | `Modules/Printing.bas:69-83` |
| Printer thermal | Simpan `prevPrinter`; `Application.ActivePrinter = FindPrinter("EPSON TM-T88V Receipt")`; gagal -> "Printer thermal tidak terdeteksi."; restore printer setelah selesai | `Printing.bas:85-89,136-153,293-316` |
| Sheet label | `Paper.Visible`, `Activate`, pakai named ranges `paper_part`, `paper_qty`, `paper_unique`, `print_copy_area`, `print_mode`, `print_post` | `Printing.bas:91-117,130-131` |
| Unique thermal | `CompName = Right(Environ("computername"),6)`; `Unique = CompName & (Val(Format(Now,"yymmddhhmmss")) + Val(Format(Timer-Int(Timer),"#0.00")))*100` | `Printing.bas:96,114` |
| Payload QR | `QRstring = Range("paper_part") & "." & Range("paper_qty") & "." & Unique` (3 segmen, 2 titik) | `Printing.bas:115,203` |
| QR render | `RenderQRCode "Paper", "N6", QRstring`; hapus shape lama via `DeleteShapes` | `Printing.bas:111-116,127` |
| Cetak | `ActiveWindow.SelectedSheets.PrintOut Copies:=1, Collate:=True, IgnorePrintAreas:=False` | `Printing.bas:118-120` |
| RE recreate | Jika `Range("print_mode")="recreate"`: `Run_SQL "INSERT INTO Trx_Current VALUES('" & Part & "'," & Qty & ",'" & Unique & "','RE'," & CDbl(Now - Second(Now) / 60 / 60 / 24) & ")"` | `Printing.bas:122-125,206-209` |
| A4 12-up | Slot `N4,AJ4,BF4,N14,AJ14,BF14,N24,AJ24,BF24,N34,AJ34,BF34`; QR di `A1` dicopy jadi Picture `A4_<n>`; prefix 6 char di `Offset(0,6)`; 14 digit di `Offset(4,0)`; print tiap 12 atau akhir | `Printing.bas:219-263` |
| QR engine | `RenderQRCode` -> `qr_gen` (QR ISO/IEC 18004 v1-40, mask/penalty/RS) -> `DrawQRCode` shapes; group dipaksa 55x55pt | `Modules/QRCode.bas:2457-2630` |
| DB Access lama | `LogPath = \\192.168.1.2\mis\qr_logistic\East-QR-Dump.accdb`; ADODB `Run_SQL` | `Modules/Variables.bas:3`; `Modules/Query.bas:2-36` |

### 3.2 Spesifikasi `qr.md` (acuan label)

- Alur: Database Part -> Form Input -> Tampilan Label+QR -> Hasil Cetak Nyata.
- Master: `Part, Description, Color, Qty, From, To, Packing, Workcentre, Countpoint, Include`.
- Qty: custom jika diisi, jika kosong pakai Qty database.
- Payload QR: `PARTNUMBER.QUANTITY.UNIQUE`.
- Contoh: `JNJ62-4B10.400.NER-WH26110300333705`.
- Layout: header `No DSA`, part besar, description, qty, bulan `Nov-26`, shift `1 | 2 | 3` statis/manual operator, QR, unique tercetak, footer `PRINTEC to MATTEL` utuh.
- Jika preview Excel berbeda dengan hasil cetak nyata, **ikuti hasil cetak nyata**.
- Risiko terbuka di `qr.md`: rumus unique lengkap, arti angka `0`, mode recreate detail, sumber From/To, ukuran thermal, part mengandung `.`.

### 3.3 Kondisi Web Saat Ini (`D:\Magang\WE 21 11`)

| Area | Status | Ref |
|---|---|---|
| Stack | Vite + React 18 + TS + Tailwind + Supabase, SPA | `package.json` |
| Halaman cetak | `BuatLabelPage` single item, preview thermal/A4 | `src/pages/BuatLabelPage.tsx` |
| Print handler | Kosong: `handlePrint = () => {}` | `BuatLabelPage.tsx:69` |
| Unique | Hardcoded `NER-WH261125010622` | `BuatLabelPage.tsx:5,67,279,299` |
| Copies/ESC-POS | State ada, tidak efektif untuk cetak | `BuatLabelPage.tsx:27,30,305-321` |
| A4 preview | 12 slot teks, tanpa QR/prefix-timestamp | `BuatLabelPage.tsx:283-303` |
| Data master | `getPartsMaster()` dari `parts_master` | `src/lib/api.ts:597-616` |
| Record label | `recordLabelPrint()` dead code; RPC `record_label` tidak return unique/id, selalu generate unique `NER-WH...`, RE hanya log | `src/lib/api.ts:618-631`; `000_main_query_supabase.sql:2021-2057` |
| QR web | `CrispQRCode` pakai `qrcode` SVG, ECC M, margin 4 | `src/components/CrispQRCode.tsx` |
| Scan payload | `formatScan = item_name.qty.unique_id` | `src/lib/parser.ts:173-175` |

## 4. Gap Utama

1. **Print action belum ada** - tombol Cetak Label tidak melakukan apa pun.
2. **Single-item only** - belum ada queue/list multi-item seperti Excel `print_copy_area`.
3. **Unique tidak sesuai keputusan** - web pakai hardcoded/format DB, bukan format Excel lama.
4. **Copies belum dijalankan** - Excel membuat unique+QR baru per copy; web belum.
5. **RE/recreate belum parity** - Excel insert `Trx_Current` locator `RE`; web RPC hanya tulis `log_entry` RE dan generate unique baru.
6. **Whitelist enforcement lemah** - UI pilih dari master, tapi RPC/server harus menolak part non-master secara eksplisit.
7. **Layout label belum final** - perlu disesuaikan ke hasil cetak nyata (`qr.md` Gambar 4), termasuk footer utuh dan shift statis.
8. **Direct thermal printing belum ada** - perlu jalur printer thermal nyata; browser print biasa belum cukup sebagai target yang diminta.

## 5. Target Perilaku Baru

### 5.1 Form & Queue (familiar Excel)

- User memilih part dari `parts_master` saja (searchable select).
- Field: Part, Description readonly, Qty (default master, bisa custom), Copies, Mode Normal/RE, Tipe Thermal/A4, bulan/metadata label sesuai kebutuhan.
- Tombol **Tambah ke Daftar** memasukkan baris ke queue.
- Queue menampilkan: No, Part, Description, Qty, Copy, Mode, Status, Unique/Payload, aksi hapus/duplikat/edit.
- Bisa cetak banyak baris dalam satu aksi, seperti `print_copy_area`.

### 5.2 Unique & Payload

- **Unique format Excel lama** (keputusan user):
  - `CompName = Right(machine/name, 6)` ekuivalen di web; karena `Environ("computername")` tidak ada di browser, gunakan sumber yang konsisten dan terdokumentasi (mis. setting device/printer station name yang disimpan lokal, atau konfigurasi workstation). Harus 6 char kanan.
  - `Unique = CompName & (Val(Format(Now,"yymmddhhmmss")) + Val(Format(Timer-Int(Timer),"#0.00"))) * 100`.
  - Implementasi JS harus meniru hasil numerik/string VBA sedekat mungkin; tambahkan test golden cases.
- Payload QR: `PART.QTY.UNIQUE`.
- **Copies**: setiap copy menghasilkan Unique baru, QR baru, record baru (ikuti Excel loop `For i = 1 To cel`).

### 5.3 RE / Recreate

- Ikuti Excel: saat mode recreate, label dicetak dan sistem mencatat transaksi RE.
- Excel lama: insert ke `Trx_Current` dengan locator `'RE'` dan waktu `CDbl(Now - Second(Now)/60/60/24)`.
- Web target: pertahankan semantik data yang setara (record/audit RE bisa dilacak), sambil menyimpan metadata label di `labels`. Perlu mapping eksplisit ke `trx_current`/`log_entry` agar scan/log tetap konsisten.
- Karena user meminta "ikuti Excel aja pokoknya", default implementasi: RE tetap menghasilkan label seperti normal flow cetak Excel (unique baru per copy), plus pencatatan RE. Jika nanti ingin reuse unique, itu perubahan perilaku dan harus diminta terpisah.

### 5.4 Whitelist Item / Database

- Sumber pilihan cetak hanya `parts_master`.
- RPC/server-side validation: part harus ada di `parts_master`; tolak part bebas/unknown.
- Pertimbangkan field `include`/status aktif jika bisnis ingin membatasi item yang boleh dicetak.
- Simpan metadata cetak untuk audit: part, qty, unique, payload, print_type, mode, created_by, created_at, station/printer, batch id.

## 6. Desain Data / Supabase

> Jangan edit migration lama yang sudah applied. Buat migration baru.

### 6.1 Tabel

1. **`parts_master`** (sudah ada)
   - Tetap jadi whitelist.
   - Pastikan bisa menyimpan From/To/Packing/Color/Description/Qty default/Countpoint/Include.
   - Konfirmasi apakah `from_loc/to_loc` kosong di master berarti default `PRINTEC/MATTEL`.

2. **`labels`** (sudah ada)
   - Pakai kolom existing: `unique_code, part, qty, md_date, print_type, recreated_from, created_by, created_at`.
   - Tambah kolom audit yang dibutuhkan via migration baru, misalnya:
     - `payload text`
     - `mode text` (`Normal`/`RE`)
     - `month_label text` (mis. `Nov-26`) jika dipakai
     - `from_loc text`, `to_loc text`
     - `station_name text` / `comp_name text`
     - `batch_id uuid` / `print_job_id`
     - `print_status text` (`created`, `sent`, `failed`, `cancelled`)
     - `error_message text`

3. **`print_jobs` / `print_job_items`** (opsional, disarankan)
   - `print_jobs`: id, created_by, print_type, printer_name, status, requested_at, completed_at.
   - `print_job_items`: id, job_id, label_id, part, qty, copies_index, unique_code, status, error.
   - Berguna untuk queue besar, retry, dan audit.

### 6.2 RPC/API

- Ganti `recordLabelPrint` dead code dengan fungsi nyata.
- RPC usulan:
  - `create_print_label(...)` -> return satu label `{id, unique_code, payload, ...}`.
  - `create_print_batch(...)` -> terima array item/copies, buat label rows dalam transaksi, return rows.
- Validasi RPC:
  - `auth`/approved user.
  - `part` ada di `parts_master`.
  - `qty > 0`, `copies >= 1`.
  - `print_type in ('thermal','a4')`.
  - `mode` valid.
- RE mode: selain insert label, buat pencatatan RE yang setara Excel (`trx_current` locator RE atau log/event yang jelas). Jangan silent.

### 6.3 Kompatibilitas Scan

- Payload harus tetap `PART.QTY.UNIQUE`.
- `src/lib/parser.ts` saat ini memecah 3 segmen; aman selama Unique tidak mengandung titik.
- Unique Excel lama biasanya numerik panjang setelah CompName; tetap pastikan tidak ada `.`.
- Tambah test roundtrip parser dengan format Excel lama.

## 7. Direct Thermal Printing (keputusan user #4)

Ini bagian paling penting secara implementasi. Excel lama mencetak lewat driver printer Windows + COM (`ActivePrinter` + `PrintOut`). Web browser tidak punya akses COM yang sama.

### 7.1 Opsi Teknis

| Opsi | Kelebihan | Kekurangan | Kesesuaian |
|---|---|---|---|
| **WebUSB/WebSerial + ESC/POS** | Direct ke printer thermal, kontrol raw | Butuh printer mendukung ESC/POS, permission browser, HTTPS/secure context, mapping font/QR ESC/POS, ukuran kertas harus diketahui | Bagus jika printer target ESC/POS |
| **Local Print Agent/Bridge** | Paling dekat perilaku Excel; bisa panggil driver Windows/printer name | Butuh app kecil di workstation (Node/Electron/.NET/service), deployment & maintenance | **Paling realistis** untuk "langsung ke printer thermal" seperti Excel |
| **Browser Print Dialog** | Mudah | User masih harus pilih printer; bukan "langsung" | Tidak sesuai permintaan user |
| **QZ Tray / vendor bridge** | Jembatan browser-ke-printer | Dependency pihak ketiga, instalasi client | Alternatif jika disetujui |

### 7.2 Rekomendasi

- **Fase implementasi yang diminta user: direct thermal**. Rekomendasi arsitektur: **Local Print Agent** di workstation Windows yang menerima job dari web app (localhost HTTP/WebSocket atau queue Supabase/Realtime) lalu mencetak ke printer thermal terpasang (EPSON TM-T88V atau nama printer terkonfigurasi) menggunakan driver Windows/raw ESC-POS sesuai kemampuan device.
- Web app tetap membuat payload, unique, QR image/data, dan job record; agent hanya eksekutor cetak.
- Sertakan fallback dev: preview + "Download print job"/debug, tapi jangan mengganti target utama.

### 7.3 Hal yang harus dikonfirmasi saat implementasi

- Model printer thermal sebenarnya (EPSON TM-T88V di VBA, tapi user bilang kurang tahu ukuran).
- Koneksi printer: USB, LAN, serial?
- Apakah browser yang dipakai Chromium/Edge dan bisa install local agent?
- Apakah cetak harus silent tanpa dialog, atau dialog pilih printer masih boleh saat pertama konfigurasi?

## 8. Layout Label & Ukuran

Karena ukuran fisik belum diketahui, ambil sumber dari VBA/Excel dan `qr.md`:

- **Thermal Excel**: render QR ke `Paper!N6`, group QR 55x55pt (`QRCode.bas:2479-2482`), cetak sheet `Paper` dengan `PrintOut`. Layout fisik detail ada di sheet `Paper` (named ranges/cell layout) — perlu inspeksi workbook XML/sheet.
- **A4 Excel**: 12 slot tetap; QR dicopy sebagai picture `A4_<n>`; ada prefix 6 char dan 14 digit timestamp.
- **`qr.md` target nyata**: header `No DSA`, part besar, description, qty, `Nov-26`, shift `1 | 2 | 3` statis, QR, unique terbaca, footer `PRINTEC to MATTEL` utuh. Ikuti hasil cetak nyata bila beda dari preview.
- **Action**: sebelum final CSS/print template, ekstrak page setup/print area/margin/column width/row height dari sheet `Paper` dan `PaperA4` di workbook XML. Ini jadi sumber ukuran awal.

## 9. Rencana Implementasi (file/fungsi)

### 9.1 Frontend (`D:\Magang\WE 21 11`)

- `src/pages/BuatLabelPage.tsx`
  - Ubah dari single-item ke queue + form.
  - Tambah state: `queue`, `batchStatus`, `selectedPrinter/station`, `monthLabel`, `loading`, `errors`.
  - `handlePrint` nyata: validasi -> create labels/print job -> kirim ke thermal print service/agent -> update status.
  - Pisahkan komponen: `LabelForm`, `LabelQueueTable`, `ThermalPreview`, `A4Preview`, `PrintStatusBar`.
- `src/lib/api.ts`
  - Tambah `createPrintLabels(...)`, `createPrintJob(...)`, `getPrintableParts()`.
  - Kembalikan `id, unique_code, payload`.
  - Jangan pakai `recordLabelPrint` lama apa adanya.
- `src/lib/database.types.ts`
  - Sinkron tabel/RPC baru.
- `src/lib/label.ts` (baru)
  - Generator Unique format Excel lama.
  - Builder payload `PART.QTY.UNIQUE`.
  - Validator whitelist/qty/copies/mode.
- `src/components/PrintableThermalLabel.tsx` / `PrintableA4Labels.tsx` (baru)
  - Layout cetak sesuai `qr.md` dan sheet Excel.
- `src/components/CrispQRCode.tsx`
  - Reuse; pastikan payload final dan ukuran cetak thermal.

### 9.2 Print Agent / Bridge (baru, untuk direct thermal)

- Lokasi usulan: `D:\Magang\WE 21 11\tools/thermal-print-agent` atau folder terpisah.
- Tanggung jawab:
  - expose endpoint lokal aman (mis. `http://localhost:PORT/print`).
  - terima job label (payload, QR image/SVG/ESC-POS bytes, copies, printer name).
  - kirim ke printer thermal Windows.
  - balikan status sukses/gagal per job/item.
- Konfigurasi: nama printer default `EPSON TM-T88V Receipt` (dari VBA), tapi bisa diubah.

### 9.3 Supabase

- Migration baru: kolom audit labels, RPC create/batch, print_jobs jika dipakai.
- Policy RLS untuk insert/select labels/print jobs.
- Pastikan `parts_master` tidak bisa dibypass lewat RPC.

### 9.4 Tests

- `src/__tests__/labelUnique.test.ts` - golden cases format Unique Excel.
- `src/__tests__/printQueue.test.ts` - copies menghasilkan N label unik.
- `src/__tests__/qrRoundtrip.test.ts` - payload Excel-format tetap bisa diparse.
- `src/__tests__/partsWhitelist.test.ts` - part non-master ditolak.

## 10. Verifikasi

- **Unit**: Unique format Excel lama; payload `PART.QTY.UNIQUE`; copies=N => N unique berbeda; RE mode sesuai aturan; part non-master ditolak.
- **Integration**: tambah 3 item queue, total copies > 3, buat job, cek rows `labels`/job; QR tiap copy unik.
- **Scan regression**: QR hasil web bisa diparse `src/lib/parser.ts` dan diterima flow scan existing.
- **Thermal device**: uji ke printer thermal nyata (EPSON TM-T88V bila tersedia). Cek keterbacaan QR, alignment, margin, footer utuh, shift `1|2|3` statis.
- **A4**: 13 label => 2 halaman, slot benar, QR terbaca.
- **Failure modes**: printer offline, part non-master, qty invalid, cancel job, duplicate submit.

## 11. Risiko & Pertanyaan Terbuka

1. **Ukuran fisik thermal belum pasti** - user minta pakai sumber VBA/Excel; perlu ekstrak layout sheet `Paper` dari workbook XML untuk nilai awal.
2. **Direct thermal dari browser** - browser murni tidak bisa akses Windows printer driver seperti VBA. Butuh local print agent/bridge; ini keputusan arsitektur penting.
3. **Format Unique Excel vs contoh `qr.md`** - user memilih Excel lama, tapi `qr.md` menampilkan contoh `NER-WH...`. Harus dipastikan data existing/scan downstream menerima format Excel lama.
4. **`Environ("computername")` di web** - browser tidak expose; perlu strategi station name 6-char yang konsisten.
5. **RE semantics** - Excel insert `Trx_Current` RE; web punya `labels` + `trx_current` + `log_entry`. Harus dipetakan agar laporan tidak ganda/salah.
6. **Part mengandung titik (`.`)** - merusak parser payload 3 segmen.
7. **From/To, angka `0`, `No DSA`, bulan** - beberapa masih perlu konfirmasi bisnis (`qr.md` bagian Risiko).

## 12. Langkah Eksekusi Berikutnya

1. Ekstrak layout `Paper`/`PaperA4` dari workbook XML (page setup, named ranges, cell positions, ukuran QR).
2. Konfirmasi strategi direct thermal: local print agent vs bridge yang disetujui.
3. Buat migration Supabase untuk label/job audit + RPC return value.
4. Implementasi `label.ts` (Unique Excel format) + tests.
5. Refactor `BuatLabelPage` jadi queue-based + print handler nyata.
6. Implementasi thermal print agent dan integrasi tombol Cetak Label.
7. Uji ke printer thermal nyata dan sesuaikan layout dari hasil cetak.
