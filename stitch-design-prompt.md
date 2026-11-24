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

