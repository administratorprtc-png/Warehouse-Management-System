# Stitch Design Prompt: Modern Rugged Warehouse Mobile Web App (Locator List)

Dokumen ini berisi spesifikasi desain & prompt siap pakai untuk platform generator UI/UX seperti **Google Stitch**, Figma AI, v0, atau desainer antarmuka untuk me-recreate 3 halaman utama: **Dashboard Transaksi**, **Scan OUT (Batch Mode)**, dan **Profile Page**.

---

## 🎨 Design Philosophy & Theme Guidelines (Rugged Enterprise Industrial)

1. **Target Hardware & Environment**:
   - Device: Rugged Android Mobile Handhelds (Zebra TC26, Honeywell ScanPal, Honeywell EDA51, atau smartphone operator).
   - Layar: Resolusi compact 720p - 1080p, aspect ratio 18:9 atau 19:9.
   - Situasi Operasional: Gudang industri dengan pencahayaan tinggi atau rendah, operator sering memakai sarung tangan kerja, orientasi *single-hand thumb-friendly interaction*.

2. **Design Tokens & Palette**:
   - **Primary / Inbound (Masuk)**: Deep Tech Blue (`#1E40AF` / `#2563EB`) — simbol presisi dan penerimaan stok.
   - **Warning / Moving (Relokasi)**: Industrial Amber / Safety Orange (`#D97706` / `#F59E0B`) — simbol perhatian dan pergerakan antar rak.
   - **Danger / Outbound (Keluar)**: High-Visibility Rose Red (`#DC2626` / `#E11D48`) — simbol pengurangan dan pengeluaran barang.
   - **Background**: Industrial Clean Neutral Slate (`#F8FAFC` base, `#FFFFFF` cards, `#0F172A` untuk camera viewfinder).
   - **Typography**: Inter / SF Pro Display untuk judul dan teks UI, JetBrains Mono / Roboto Mono untuk Nomor Barcode, NIK, dan Tanggal MD.
   - **Touch Targets**: Minimum tinggi tombol 48px – 56px dengan radius rounded-2xl (`16px - 20px`), efek tactile haptic/active scale feedback (`active:scale-[0.98]`).

---

## 📱 Page 1: Dashboard Transaksi (Menu Utama Operator)

### Prompt Deskripsi untuk Stitch:
> *"Create a rugged enterprise mobile web UI for a Warehouse Management System transaction launcher. Mobile viewport (390px x 844px). The screen has a clean top navigation bar with a subtle warehouse logo, app title 'Locator List - Printec', and a compact pill showing the active operator's NIK (e.g. 'MG057'). Below the header, there is an operator greeting card with a shift status indicator ('Shift Pagi • Online'). The core of the screen features 3 large, bold, highly tactile action cards stacked vertically, optimized for one-thumb clicking on a Zebra handheld terminal:*
>
> 1. *Card 1 (IN - Barang Masuk): Bright blue accent, large material icon 'input', title '1. IN (Barang Masuk)', subtitle 'Scan & masukkan material ke rak lokator tujuan'. Right chevron indicator.*
> 2. *Card 2 (MOVE - Relokasi): Industrial safety amber accent, material icon 'swap_horiz', title '2. MOVE (Relokasi)', subtitle 'Pindahkan stok dari satu rak ke rak lain'. Right chevron indicator.*
> 3. *Card 3 (OUT - Barang Keluar): High-contrast rose red accent, material icon 'output', title '3. OUT (Barang Keluar)', subtitle 'Scan langsung barcode item keluar tanpa pilih lokator'. Right chevron indicator.*
>
> *At the bottom, an ergonomic modern floating bottom navigation bar with 3 frosted-glass tabs: 'Transaksi' (active with blue indicator), 'Scan OUT', and 'Profil'. Modern industrial aesthetic with rounded-2xl geometry, subtle drop shadows, and high text contrast."*

---

## 📷 Page 2: Scan OUT (Pengeluaran Barang Cepat & Batch Submission)

### Prompt Deskripsi untuk Stitch:
> *"Create an industrial handheld scanner screen for warehouse material picking & dispatch (OUT process). Mobile viewport (390px x 844px).*
>
> *Screen Layout & Components:*
> 1. *Top Header: Back button arrow, screen title 'Scan Barang Keluar (OUT)', and an active badge 'Batch Mode'.*
> 2. *Camera Viewfinder Card (Top Half): A sleek dark slate/black industrial camera frame with subtle laser scanning red targeting reticle / crosshair animation. In the top corner of the frame: a toggle button ('Nyalakan / Matikan Kamera') and a green blinking live feed indicator.*
> 3. *Hardware Barcode Wedge Input (Middle): An accessible pill-shaped search/scan input bar with a barcode icon and a red 'Scan' button, allowing instant physical hardware scanner input or manual barcode typing.*
> 4. *Live Scanned Items Queue (Bottom Half): A card container titled 'Daftar Antrean Scan OUT' with a counter chip showing total scanned (e.g. '3 Item'). Each item row displays:*
>    - *Item part name (bold, truncation-safe).*
>    - *Metadata pill: Rack/Locator location (e.g. 'Rak: LOK-F14-L1'), Unique ID in monospaced font, and MD date.*
>    - *Warning Status Flag: If an item is expired, show a prominent red pill 'Item sudah Expired' with a subtle warning tint background.*
>    - *Quantity badge (e.g. '500 pcs') and a quick remove '✕' icon button.*
> 5. *Sticky Bottom Action: A prominent high-visibility red button span full width: 'SUBMIT PENGELUARAN KE DATABASE (3)', with cloud upload icon.*
> 6. *Include a modal pop-up overlay showing a confirmation summary before final submit, and a toast notification with tactile sound trigger visualization."*

---

## 👤 Page 3: Profile & Security Gate (Kelola Akun Operator)

### Prompt Deskripsi untuk Stitch:
> *"Create a clean, minimalist operator profile and account security mobile screen for a warehouse web app. Mobile viewport (390px x 844px).*
>
> *Components:*
> 1. *Top Header: Title 'Profil Pengguna' and company branding mark.*
> 2. *Profile Identity Card: Centered high-contrast card with:*
>    - *Circular avatar with bold initials in deep navy (e.g. 'DA').*
>    - *Operator Full Name (large bold font).*
>    - *Company Employee ID: 'NIK: MG057' in monospaced badge.*
>    - *Authorization Status: An emerald pill badge with a shield icon stating 'Staff Operasional Disetujui'.*
> 3. *System Info / Diagnostic Tile: Light slate panel detailing app version ('v0.1.0-prod'), connectivity status ('Koneksi: Online (Latency 24ms)'), and active warehouse location ('Printec Cikarang Plant').*
> 4. *Bottom Action: A large red emergency/logout button with logout icon: 'Log Out (Keluar Akun)', prompting confirmation.*
> 5. *The screen retains the consistent 3-tab floating bottom navigation bar with 'Profil' tab highlighted in dark navy slate."*

---

## 📋 Ringkasan Key Features untuk Desainer UI

| Aspek | Rekomendasi Desain Baru |
|---|---|
| **Visual Hierarchy** | Tombol IN, MOVE, OUT harus memiliki visual weight yang setara namun dibedakan secara tegas lewat kode warna (Biru, Kuning, Merah). |
| **Ergonomi Handheld** | Tempatkan tombol aksi penting (Submit, Scan, Buka Kamera) di jangkauan jempol bawah (bottom 40% area layar). |
| **Status Expired (MD)** | Harus sangat kontras (`bg-rose-600 text-white`) agar operator gudang langsung sadar jika ada item yang melewati tanggal kadaluarsa. |
| **Micro-Interactions** | Tambahkan animasi scan bar bergerak pada viewfinder kamera, pulse effect pada live camera dot, dan ripple effect pada tombol submit. |

---

## Admin Console: Excel-Parity Screens (Desktop / Tablet)

Prompt di bawah ini untuk halaman **admin-only** yang dijelaskan di `next.txt`
BAGIAN 4-5 dan `Makro PROJECT.md`. Prinsipnya: operator tidak perlu "kaget"
saat pindah dari workbook Excel ke web app — tabel tetap terlihat seperti
sheet Excel (grid padat, header + filter per kolom), bukan kartu-kartu modern.
Target viewport utama: desktop 1440x900, fallback tablet landscape 1024x768.

### Global constraints (berlaku untuk semua layar di bawah)

> *"Design an admin-only web console for a warehouse management system. Desktop-first viewport 1440x900 with a 1024x768 tablet fallback. Keep the existing industrial design language: deep navy `#1E3A8A` primary, blue `#2563EB`, amber `#D97706`, danger red `#DC2626`, slate `#F8FAFC` background, Inter for UI text and JetBrains Mono for Part codes, Unique IDs, Time and NIK. Use a persistent 64-unit left sidebar containing these links in order: 'Admin Database', 'Data Table', 'Inventory', 'Log & Output', 'Buat Label', 'Daftar MD', 'Kelola Pengguna'. Sticky top bar with a global search field, optional date-range control, operator ADMIN badge and an 'Unduh Excel (.xlsx)' button. Data screens must look like a dense enterprise spreadsheet: thin 1px gridlines, compact 28-32px rows, sticky header, inline filter input directly under every column header, horizontal scrolling instead of responsive card stacking. Avoid marketing-dashboard cards for tabular data."*

### Page 4: Inventory (INV)

> *"Create the Inventory screen (admin) that mirrors Excel sheet INV. Above the grid: two segmented toggles 'Cari Part' and 'Cari Lokator' plus a keyword field and a large total card showing 'SUM(Qty)' exactly like `inv_total`. The grid columns are: Lokator | Part | Deskripsi | Qty | MD | Status, with a filter input under each header. Rows are compact and white with subtle hover; expired items get a strong red background and the exact badge 'Item sudah Expired'; manual items get a small 'Manual' badge. Clicking a row highlights it; multi-select with checkboxes reveals a floating danger button 'THROW (N)' beside the selection, similar to the old floating `shape_throw` button. Include a sticky footer showing filtered row count and total Qty. Show empty, loading and error states."*

### Page 5: THROW confirmation + lot breakdown

> *"When 'THROW' is clicked, open a centered confirmation modal. Focus and visual emphasis must be on the safe option: 'Batal' is the default button, 'Konfirmasi THROW' is a red secondary action. Title: 'Confirm THROW these items?'. The modal body has two tables: (1) selected aggregate rows with requested Qty; (2) lot allocation with columns Lot / Unique | Lokator | Part | Qty tersedia | Qty diambil | Kumulatif. The allocation stops exactly when cumulative quantity equals the requested total — never exceed it. Show a small progress indicator 'Kumulatif 150 / 150'. The final button is 'THROW (n lot)'. On success, close the modal, show a toast and refresh the Inventory grid; the affected rows appear in Log with status THROW."*

### Page 6: Log & Output

> *"Create the Log & Output screen (admin) with two tabs: 'Log' and 'Output'. Both use the same dense Excel-style grid with a filter row under every column header. The Log grid has 7 columns mapping to Excel sheet LOG columns B:H; use the workbook's header names, monospaced Unique and Time, and colored status pills: OUT, OUT PREPARE, RETURN, RE, THROW, and a muted 'Diarsipkan' state. Above the grid place two date inputs 'Dari' and 'Sampai' with a helper label 'Week Ending (Sabtu)' and quick presets 'Minggu ini', 'Minggu lalu'. Group or band rows by week_ending. Do not display dynamic table names like Log_YYMMDD; present one continuous table. Include 'Unduh Excel (.xlsx)' for the filtered view."*

### Page 7: Buat Label (label baru / cetak ulang)

> *"Create an admin-only 'Buat Label' screen. Left side is a form: Part combobox sourced from the parts master (show Part, Deskripsi, Color, Packing, From-To, Qty, Workcentre, Countpoint, Include), Qty, Jumlah Copy, Mode radio 'Normal' / 'Recreate (RE)', and Print type 'Thermal' / 'A4 12-up'. Right side is a live label preview: high-contrast QR with payload exactly `Part.qty.Unique`, a generated Unique in monospaced text, and label lines for Deskripsi, Color, Packing and 'From to To'. Thermal preview is one label per page with QR about 55x55 points and a generous quiet zone; A4 preview is a 12-slot grid ordered N4, AJ4, BF4, N14, AJ14, BF14, N24, AJ24, BF24, N34, AJ34, BF34, with a 6-character prefix and 14-digit timestamp suffix on each label. Bottom sticky action: 'Cetak Label' using browser print/PDF, plus a clearly secondary 'ESC-POS Thermal' toggle. When Mode = Recreate, show an activity panel entry 'RE' after printing. Never generate a new payload format and never change an existing Unique — it is created once and reused for reprints."*

### Page 8: Data Table persis seperti Excel

> *"Recreate /admin/table-data so it looks like the original Excel worksheet, not a redesigned dashboard. Full-width dense table with exactly these 10 columns in this order: Part | Qty | Unique | Locator | Time | Keterangan | MD | Status | NIK | Nama User. Header row has the column name in uppercase plus one text filter input immediately beneath it. Use 1px `#E2E8F0` gridlines, sticky header, 28-32px row height, right-aligned numeric Qty, monospaced Unique / Time / NIK, and a red row background when Status shows Expired with the exact text 'Item sudah Expired'. Show a footer with 'Menampilkan X / Y baris' and total Qty. Top-right actions: 'Reset Filters', refresh icon, and 'Unduh Excel (.xlsx)'. Do not hide columns, do not convert the table into cards on smaller screens, and do not replace the Excel-style filter row with a separate advanced-filter panel."*

### Negative constraints untuk semua prompt admin

> *"Do not invent a new QR payload format; keep `Part.qty.Unique`. Do not display or request any Access / ADO / OLEDB / BOM.accdb / East-QR-Dump.accdb connection. Do not show `raw_password` or a 'lihat kredensial' control. Do not auto-confirm THROW or destructive deletes. Do not rename the exact labels 'Item sudah Expired', 'OUT PREPARE', 'KURASAN-IN', 'RETURN', 'RE' and 'THROW'. Do not turn the Excel-parity tables into card grids or hide columns behind responsive breakpoints."*

