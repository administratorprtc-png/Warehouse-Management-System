# PROJECT.md — Dokumentasi Lengkap Sistem QR / Scan Transaksi (Excel VBA)

> Dokumen ini dibuat dari **hasil ekspor seluruh komponen VBA** workbook
> `QRCode rev2.2 Printec Racking System 2025 FIX Last.xlsm` yang berada di folder ini.
> Tujuannya: menjadi **acuan paritas fitur** saat sistem ini dibuat ulang sebagai **web app yang sudah terhubung ke Supabase** (scope awal web app: **scan + transaksi**).
>
> Semua referensi kode ditulis dalam format `path/ke/file:baris`, mengacu pada file teks hasil ekspor di folder ini.
> Bahasa dokumentasi: Indonesia. Tidak ada file source yang diubah saat penyusunan dokumen ini.

---

## Daftar Isi

1. [Informasi Dokumen](#1-informasi-dokumen)
2. [Ringkasan Eksekutif](#2-ringkasan-eksekutif)
3. [Artefak Ekspor & Batasan Analisis](#3-artefak-ekspor--batasan-analisis)
4. [Arsitektur Sistem](#4-arsitektur-sistem)
5. [Inventaris Sheet (Microsoft Excel Objects)](#5-inventaris-sheet-microsoft-excel-objects)
6. [Inventaris Modul & Form](#6-inventaris-modul--form)
7. [Kamus Data & Terminologi Bisnis](#7-kamus-data--terminologi-bisnis)
8. [Model Data / Database Access](#8-model-data--database-access)
9. [Daftar Lengkap Prosedur](#9-daftar-lengkap-prosedur)
10. [Katalog Fitur](#10-katalog-fitur)
11. [Flow End-to-End](#11-flow-end-to-end)
12. [Mesin Barcode / QR](#12-mesin-barcode--qr)
13. [Aturan Bisnis, Konstanta & Named Range](#13-aturan-bisnis-konstanta--named-range)
14. [Temuan Teknis, Bug & Code Smell](#14-temuan-teknis-bug--code-smell)
15. [Kode Mati / Eksperimen / Scratch](#15-kode-mati--eksperimen--scratch)
16. [Bab Migrasi: Excel → Web App + Supabase](#16-bab-migrasi-excel--web-app--supabase)
17. [Lampiran](#17-lampiran)

---

## 1. Informasi Dokumen

| Item | Nilai |
|---|---|
| Nama workbook asli | `QRCode rev2.2 Printec Racking System 2025 FIX Last.xlsm` |
| Waktu ekspor | `2026-11-24 11:53:51` (`_INDEX.txt:2`) |
| Jumlah komponen VBA | 21 (`_INDEX.txt:4-20`) |
| Komposisi | 9 sheet object + 7 standard module + 1 UserForm + 2 artefak teks (`_INDEX.txt`, `_PROCEDURES.txt`) |
| Lokasi dokumentasi | `PROJECT.md` (file ini) |
| Sumber data eksternal (VBA) | `\\192.168.1.2\mis\qr_logistic\East-QR-Dump.accdb` (`Modules/Variables.bas:3`) |
| Sumber data eksternal (QueryTable) | `\\192.168.1.2\mis\QR_LOGISTIC\BOM.accdb` (`xl/connections.xml`, sheet `DATABASE`) |
| Provider database | `Microsoft.ACE.OLEDB.12.0` (`Modules/Query.bas:13,49`) & ODBC MS Access (`xl/connections.xml`) |
| Printer thermal | `EPSON TM-T88V Receipt` (hard-coded, `Modules/Printing.bas:85`) |
| Pembuat dokumen | Rangkuman statis dari source VBA + inspeksi XML `Copy of QRCode rev2.2 Printec Racking System 2025 FIX Last.xlsm`; tidak ada eksekusi workbook |

### 1.1 Cara membaca nomor baris

- `_PROCEDURES.txt` memakai **nomor baris CodeModule VBE** (`L1`, `L31`, …), hasil dari `Module2.ListProcs` (`Modules/Module2.bas:90-111`).
- File `.bas` hasil ekspor memiliki baris header tambahan. Untuk `Modules/QRCode.bas`, **nomor baris file = angka VBE + 2** (header `Attribute VB_Name` + `Rem ***** BASIC *****`).
- Dokumen ini memakai **nomor baris file hasil ekspor**, kecuali disebutkan lain.

### 1.2 Cakupan & batasan analisis

Sebagian metadata workbook yang tidak ikut terekspor ke file VBA kini **sudah diverifikasi** langsung dari arsip XML `Copy of QRCode rev2.2 Printec Racking System 2025 FIX Last.xlsm` (`xl/workbook.xml`, `xl/connections.xml`, `xl/tables/table1.xml`, `xl/worksheets/*.xml`, `xl/drawings/drawing*.xml`):

| Item | Status | Keterangan |
|---|---|---|
| Definisi **named range** (`scan_upload`, `raw_inv`, `inv_formulas`, `log_from`, …) | **Terverifikasi** | Alamat sel lengkap tercatat di [13.2](#132-named-range-yang-dipakai) |
| **QueryTable / ListObject connection string** sheet `DATABASE` | **Terverifikasi** | Mengarah ke `BOM.accdb` tabel `Barcode` (lihat [8.1](#81-koneksi)) |
| **Rumus sheet** (`SCAN`, `INV`, `LOG`, `PRINT`, `raw`, `paper`, `paperA4`) | **Terverifikasi** | Lookup `database[...]` dan `OFFSET` tercatat di [13.4](#134-rumus-kunci-per-sheet) |
| **Shape / tombol & macro assignment** | **Terverifikasi** | Mapping `drawing1.xml`–`drawing4.xml` tercatat di [13.5](#135-mapping-tombol-shape--macro) |
| **PageSetup / PrintArea / ukuran kertas** | Belum dianalisis | Ukuran label thermal & A4 di pengaturan cetak XML sheet belum diekstrak |
| Design-time property UserForm (`DatePicker.frx`) | Belum dianalisis | Isi `cmbMonth` / `cmbYear` ada di file biner `Forms/DatePicker.frx` |
| Format visual sel & warna template | Belum dianalisis | Styling sel/proteksi detail ada di `xl/styles.xml` |

---

## 2. Ringkasan Eksekutif

Sistem ini adalah **aplikasi gudang berbasis Excel** untuk alur:

```
Cetak label QR (Part.Qty.Unique)
        ↓
Scan QR di sheet SCAN → daftar transaksi pending
        ↓
Submit → tulis Trx_Current (+ Out_Prepare / RETURN bila perlu)
        ↓
Cek stok (Inventory) → THROW bila perlu
        ↓
Lihat Log / Output → Arsip mingguan (Log_YYMMDD, Output_YYMMDD)
```

Karakteristik penting:

1. **Excel sebagai UI + query engine + printer.** Excel bukan hanya tampilan: ia menjalankan SQL ADODB, mengolah hasil dengan rumus, menggambar QR dengan `Shape`, dan mencetak lewat `PrintOut`.
2. **Access sebagai satu-satunya source of truth.** Semua transaksi dan stok ada di satu file `.accdb` di share network (`Modules/Variables.bas:3`). Excel menjaga status koneksi via `ConnStatus` (`Modules/Variables.bas:2`).
3. **Kunci penyatuan alur adalah `Unique`.** Satu `Unique` melekat pada satu label cetak, lalu dipakai untuk `OUT`, `RETURN` (kurasan), `RE` (cetak ulang), `THROW` (buang), dan arsip.
4. **Dua jalur status untuk OUT PREPARE.** UI memakai locator `"OUT PREPARE"`, tetapi `Trx_Current` menyimpan `"OUT"`; jejak aslinya masuk tabel `Out_Prepare` (`Modules/Main.bas:21-26,44-47`).
5. **Ada dua mesin QR:** jalur Excel (`bc_2Dms`, `DrawQRCode`, `RenderQRCode`) dan jalur LibreOffice/Calc (`bc_2D`, `bc_1D`). Yang aktif di workbook ini adalah jalur Excel.
6. **Banyak macro lama masih hidup:** `Macro1`, `Macro5`, `asgdhas`, `ahsgdasd`, `Test_RenderQRCode`, `Create_GIROCODE_QR`, `DatePicker`, dan blok INSERT lama di `Scan.cls:60-73`.
7. **Untuk migrasi web:** fitur inti yang **harus** dipertahankan adalah scan parser + submit + status locator + staging pending + idempotensi `Unique`. Fitur cetak/QR/Excel-shape bersifat lokal dan perlu didesain ulang (lihat [Bab 16](#16-bab-migrasi-excel--web-app--supabase)).

---

## 3. Artefak Ekspor & Batasan Analisis

### 3.1 Asal folder ini

Folder ini adalah hasil dari `Module2.ExportAllVBA()` (`Modules/Module2.bas:15-88`). Ringkasannya:

| Langkah | Detail | Baris |
|---|---|---|
| Guard workbook belum disimpan | `MsgBox "Simpan workbook dulu sebelum export."` | `Modules/Module2.bas:24-27` |
| Guard akses VBA project | Instruksi mengaktifkan *Trust access to the VBA project object model* | `Modules/Module2.bas:29-37` |
| Guard project terkunci | `MsgBox "VBA project terkunci dengan password. Unlock dulu."` | `Modules/Module2.bas:39-42` |
| Nama folder output | `<wb.Path>\VBA_Export_<yyyymmdd_hhnnss>` | `Modules/Module2.bas:44-45` |
| File indeks | `_INDEX.txt` berisi nama workbook, waktu export, daftar komponen + `lines=` + `sheet='…'` | `Modules/Module2.bas:47-51,73-75` |
| File prosedur | `_PROCEDURES.txt` berisi daftar `Sub/Function/Property` per komponen | `Modules/Module2.bas:53-56,77-79` |
| Mapping tipe komponen | `1=Modules/.bas`, `2=Class Modules/.cls`, `3=Forms/.frm`, `100=Microsoft Excel Objects/.cls` | `Modules/Module2.bas:60-66` |
| Skip komponen | komponen bernama `ExportVBA` dilewati | `Modules/Module2.bas:59` |
| Selesai | `MsgBox` jumlah komponen + `Shell "explorer.exe …"` | `Modules/Module2.bas:86-87` |

Helper:

- `ListProcs` (`Modules/Module2.bas:90-111`) — mencari prosedur via `ProcOfLine`, menulis `L<start> (<n> baris) <signature>`.
- `SheetNameByCodeName` (`Modules/Module2.bas:113-123`) — menerjemahkan `ws.CodeName` → `ws.Name`; sumber kolom `sheet='…'` di `_INDEX.txt`.
- `MakeDir` (`Modules/Module2.bas:125-127`) — `MkDir` non-rekursif; root dibuat lebih dulu baru subfolder.

> Catatan: `_PROCEDURES.txt` masih mencantumkan `Module2` dengan `L2`, padahal di file aktual `ExportAllVBA` ada di baris 15. Ini berarti `_PROCEDURES.txt` tidak diregenerasi setelah header dokumentasi ditambahkan.

### 3.2 Daftar 21 komponen

| # | File | Baris | Sheet | Peran |
|---:|---|---:|---|---|
| 1 | `Microsoft Excel Objects/ThisWorkbook.cls` | 18 | — | Event `Workbook_Open`: read-only enforcement, refresh `database`, daftar referensi ADO |
| 2 | `Microsoft Excel Objects/Scan.cls` | 71 | `SCAN` | Parser scan + tulis baris pending |
| 3 | `Microsoft Excel Objects/Inv.cls` | 104 | `INV` | Cari part/locator, seleksi baris, THROW |
| 4 | `Microsoft Excel Objects/Log.cls` | 0 | `LOG` | Code-behind kosong |
| 5 | `Microsoft Excel Objects/Imprint.cls` | 3 | `PRINT` | Code-behind kosong; panel kontrol cetak |
| 6 | `Microsoft Excel Objects/Database.cls` | 0 | `DATABASE` | Code-behind kosong; `ListObject` bernama `database` |
| 7 | `Microsoft Excel Objects/Sheet2.cls` | 0 | `template` | Template |
| 8 | `Modules/QRCode.bas` | 2653 | — | Library barcode/QR + renderer Excel/Calc |
| 9 | `Modules/Query.bas` | 76 | — | Wrapper ADODB (`Run_SQL`, `Run_SQLMulti`) |
| 10 | `Modules/Variables.bas` | 55 | — | Global `ConnStatus`, `LogPath`, 4 makro navigasi |
| 11 | `Microsoft Excel Objects/Paper.cls` | 0 | `paper` | Layout cetak thermal |
| 12 | `Modules/Printing.bas` | 328 | — | Orkestrasi cetak thermal/A4 |
| 13 | `Microsoft Excel Objects/raw.cls` | 0 | `raw` | Staging hasil SQL (sheet penyangga navigasi) |
| 14 | `Forms/DatePicker.frm` | 333 | — | UserForm kalender (terputus / orphan) |
| 15 | `Modules/Main.bas` | 221 | — | Inti bisnis: submit, inventory, log, arsip |
| 16 | `Modules/Module1.bas` | 34 | — | Macro eksperimen |
| 17 | `Microsoft Excel Objects/PaperA4.cls` | 0 | `paperA4` | Layout cetak 12 label/halaman |
| 18 | `Modules/Module2.bas` | 127 | — | Utility ekspor VBA (asal folder ini) |
| 19 | `Forms/DatePicker.frx` | biner | — | Blob desain UserForm (tidak dianalisis) |
| 20 | `_INDEX.txt` | 21 | — | Artefak ekspor |
| 21 | `_PROCEDURES.txt` | 161 | — | Artefak ekspor |

---

## 4. Arsitektur Sistem

### 4.1 Diagram komponen

```mermaid
flowchart TB
    subgraph Excel["Excel Workbook (.xlsm)"]
        WB["ThisWorkbook.cls<br/>Workbook_Open"]
        NAV["Variables.bas<br/>Click_Scan / Inv / Log / Print"]
        SCAN["Scan.cls<br/>Worksheet_Change"]
        INV["Inv.cls<br/>Search_Part / Search_Loc / Throw_INV"]
        MAIN["Main.bas<br/>submit / Get_INV / Get_LOG / Archive_Data"]
        QUERY["Query.bas<br/>Run_SQL / Run_SQLMulti"]
        PRINT["Printing.bas<br/>Print_Thermal / Print_A4"]
        QR["QRCode.bas<br/>qr_gen / DrawQRCode / RenderQRCode"]
        DP["DatePicker.frm<br/>(orphan)"]
        RAW["Sheet raw<br/>staging SQL"]
    end

    DB[("Access East-QR-Dump.accdb<br/>\\\\192.168.1.2\\mis\\qr_logistic")]
    BOM[("Access BOM.accdb<br/>\\\\192.168.1.2\\mis\\QR_LOGISTIC")]
    DATABASE["Sheet DATABASE<br/>ListObject database"]
    PRN["Printer EPSON TM-T88V / ActivePrinter"]

    WB -->|refresh ListObject database| DATABASE
    DATABASE <-->|ODBC QueryTable| BOM
    DATABASE -->|INDEX/MATCH & VLOOKUP| SCAN
    DATABASE -->|INDEX/MATCH & VLOOKUP| INV
    DATABASE -->|INDEX/MATCH & VLOOKUP| PRINT
    WB -->|AddFromFile msado15/msador15| QUERY
    NAV --> SCAN
    NAV --> INV
    NAV --> PRINT
    SCAN -->|baris pending| MAIN
    INV --> MAIN
    MAIN --> QUERY
    INV --> QUERY
    PRINT --> QUERY
    QUERY <-->|ADO OLEDB| DB
    QUERY -->|CopyFromRecordset| RAW
    RAW --> INV
    RAW --> MAIN
    PRINT --> QR
    PRINT --> PRN
    QR -.->|tidak dipanggil| DP
```

### 4.2 Lapisan logika

| Lapisan | Komponen | Tanggung jawab |
|---|---|---|
| Entry / lifecycle | `ThisWorkbook.cls` | Akses edit, refresh data master, registrasi referensi ADO |
| Navigasi | `Variables.bas` | Tampilkan satu sheet aktif, sembunyikan lainnya, terapkan proteksi |
| Event / UI sheet | `Scan.cls`, `Inv.cls` | Terima input scanner & klik shape; ubah jadi aksi bisnis |
| Business logic | `Main.bas` | Submit transaksi, status locator, agregasi stok, log, arsip |
| Data access | `Query.bas` | Eksekusi SQL, `CopyFromRecordset`, flag `ConnStatus` |
| Staging | sheet `raw` | Tempat hasil query sebelum diolah jadi tampilan |
| Presentasi cetak | `Printing.bas`, sheet `paper`, `paperA4` | Buat `Unique`, render QR, cetak, tulis `RE` |
| Library QR | `QRCode.bas` | Encode + draw QR/barcode |
| Utility | `Module2.bas`, `Module1.bas`, `DatePicker.frm` | Ekspor VBA, eksperimen, kalender |

### 4.3 Siklus hidup satu `Unique`

```mermaid
stateDiagram-v2
    [*] --> Dibuat: Print_Thermal / Print_A4
    Dibuat --> RE: mode=recreate → INSERT Trx_Current 'RE'
    Dibuat --> OUT: scan locator OUT → submit INSERT 'OUT'
    Dibuat --> OUT_PREPARE: scan OUT PREPARE → Out_Prepare + Trx_Current 'OUT'
    OUT --> RETURN: scan KURASAN-IN → UPDATE locator='RETURN'
    OUT --> THROW: Inv.Throw_INV → INSERT 'THROW'
    OUT --> Diarsipkan: Archive_Data → Output_YYMMDD + Time=1 / DELETE
    RETURN --> Diarsipkan
    THROW --> Diarsipkan
    RE --> Diarsipkan
    Diarsipkan --> [*]
```

---

## 5. Inventaris Sheet (Microsoft Excel Objects)

| Sheet (tab) | CodeName | Berisi logika? | Fungsi utama | Referensi kunci |
|---|---|---|---|---|
| `SCAN` | `Scan` | Ya (`Worksheet_Change`) | Input scanner; parsing locator/mode/tiket; menulis baris pending | `Microsoft Excel Objects/Scan.cls:10-79` |
| `INV` | `Inv` | Ya (4 prosedur) | Pencarian stok, seleksi baris, THROW | `Microsoft Excel Objects/Inv.cls:10-113` |
| `LOG` | `Log` | Tidak | Tampilan log; diisi `Get_LOG` / `Get_Output`; AutoFilter diizinkan | `Modules/Main.bas:99-180` |
| `PRINT` | `Imprint` | Tidak | Panel toggle `print_mode`, `print_custom`, tombol cetak | `Modules/Printing.bas:3-277` |
| `DATABASE` | `Database` | Tidak (QueryTable + ListObject) | `ListObject` `database` (`B5:K6114`), menarik master `Barcode` dari `BOM.accdb` saat open | `ThisWorkbook.cls:21`, `xl/connections.xml`, `xl/tables/table1.xml` |
| `template` | `Sheet2` | Tidak | Template kosong | `_INDEX.txt:10` |
| `paper` | `Paper` | Tidak | Layout label thermal; QR di `N6` | `Modules/Printing.bas:116` |
| `paperA4` | `PaperA4` | Tidak | Layout 12 label/halaman; QR sementara di `A1` | `Modules/Printing.bas:229-238` |
| `raw` | `raw` | Tidak | Staging hasil SQL; data mulai baris 11 (`A11`/`B11`) | `Modules/Inv.cls:88-92`, `Modules/Main.bas:55-93` |

### 5.1 Perilaku navigasi antar sheet

Empat makro di `Modules/Variables.bas` berstruktur identik:

```vb
Application.ScreenUpdating = False
raw.Visible = True          ' trik: minimal satu sheet harus visible
ActiveSheet.Visible = False
<Target>.Visible = True
<Target>.Activate
<Target>.Protect            ' Log: AllowFiltering:=True
raw.Visible = False
Application.ScreenUpdating = True
```

| Makro | Sheet tujuan | Proteksi khusus | Ekstra | Baris |
|---|---|---|---|---|
| `Click_Scan` | `Scan` | `Scan.Protect` | `Range("scan_log").Select` | `Modules/Variables.bas:5-17` |
| `Click_Inv` | `Inv` | `Inv.Protect` | — | `Modules/Variables.bas:19-30` |
| `Click_Log` | `Log` | `Protect DrawingObjects:=True, Contents:=True, Scenarios:=True, AllowFiltering:=True` | — | `Modules/Variables.bas:32-43` |
| `Click_Print` | `Imprint` | `Imprint.Protect` | — | `Modules/Variables.bas:45-56` |

---

## 6. Inventaris Modul & Form

| Modul | Baris | `Option Explicit` | Tanggung jawab |
|---|---:|---|---|
| `Modules/Main.bas` | 221 | Tidak | 8 prosedur bisnis inti |
| `Modules/Variables.bas` | 55 | Tidak | 2 global + 4 navigasi |
| `Modules/Query.bas` | 76 | Tidak | 2 fungsi ADODB |
| `Modules/Printing.bas` | 328 | Tidak | 8 prosedur cetak |
| `Modules/QRCode.bas` | 2653 | Ya | ~35 fungsi encode + render barcode |
| `Modules/Module1.bas` | 34 | Tidak | 2 macro eksperimen |
| `Modules/Module2.bas` | 127 | Ya | `ExportAllVBA` + 3 helper |
| `Forms/DatePicker.frm` | 333 | Tidak | Kalender 42 label, 3 combo/label navigasi |

---

## 7. Kamus Data & Terminologi Bisnis

### 7.1 Istilah utama

| Istilah | Arti / perilaku di kode | Sumber |
|---|---|---|
| **Part** | Kode material/barang. Di tiket = bagian sebelum titik pertama. Contoh `BCP36-9991`. | `Microsoft Excel Objects/Scan.cls:40`, `Modules/QRCode.bas:25` |
| **Desc** | Deskripsi part; dibaca dari `scan_desc`, ikut baris pending, **tidak** masuk SQL | `Microsoft Excel Objects/Scan.cls:43,47` |
| **qty** | Jumlah. Di tiket = angka di antara dua titik. Di `Inventory` diagregat `SUM(qty)`; di THROW dipecah per lot | `Scan.cls:41`, `Modules/Main.bas:58-60`, `Inv.cls:96-97` |
| **Unique** | ID unik per label. Format: `Right(Environ("computername"),6) & (Val(Format(Now,"yymmddhhmmss")) + Val(Format(Timer-Int(Timer),"#0.00"))) * 100` | `Modules/Printing.bas:114,202` |
| **Ticket / QR string** | `Part & "." & qty & "." & Unique` (tepat dua titik). Contoh `BCP36-9991.100.180417.0001` | `Printing.bas:115,203`, `Scan.cls:37-42` |
| **Locator** | Kode lokasi rak gudang. Formats: `#A-01-02`, `A-01-02` (2 dash, <20 char) | `Scan.cls:17-20,35-36` |
| **`NA`** | Locator khusus: otomatis diganti `OUT` saat tiket diproses | `Scan.cls:52-59` |
| **`OUT.`** | Dinormalisasi jadi `OUT` | `Scan.cls:20` |
| **`OUT PREPARE`** | Locator virtual saat persiapan kirim. Varian `OUT-PREPARE`, `OUT_PREPARE`, `out prepare` diterima. Di DB: `Out_Prepare` menyimpanlabel asli, `Trx_Current` menyimpan `OUT` | `Scan.cls:30-33`, `Main.bas:21-26,44-47` |
| **`KURASAN-IN` / mode `K`** | Scan barang kurasan masuk; `submit` mengubah transaksi `OUT` lama dengan `Unique` sama menjadi `RETURN` | `Scan.cls:22-23`, `Main.bas:16-18` |
| **`N-OUT`** | Kembali ke mode OUT normal; locator `OUT`, mode dikosongkan | `Scan.cls:25-28` |
| **`RETURN`** | Status stok kembali dari `OUT` (kurasan masuk) | `Main.bas:17` |
| **`RE`** | Status saat cetak ulang (*recreate*): `Trx_Current` di-INSERT dengan locator `RE` | `Printing.bas:121-124,205-208` |
| **`THROW`** | Scrap/buang stok: lot dari `Inventory_Throw` ditulis ke `Trx_Current` dengan locator `THROW` | `Inv.cls:94` |
| **Trx_Current** | Tabel transaksi berjalan. `Time` = serial date Excel; `Time = 1` = sentinel hasil arsip | `Main.bas:28,188,214` |
| **Inventory / Inventory_Throw** | Stok agregat vs stok per lot yang bisa dibuang | `Main.bas:58,91` |
| **Log / Lognew / Log_YYMMDD** | Log aktif / log minggu berjalan / arsip mingguan | `Main.bas:120-123,164,205` |
| **Output1 / Output_YYMMDD** | Output aktif / arsip output mingguan | `Main.bas:199,204` |
| **OUT, MINX** | Query/view Access pendukung untuk `DELETE` saat arsip | `Main.bas:209,210-212` |
| **WE (Week Ending)** | Sabtu. `Date - Weekday(Date, vbSunday) + 7`. `LastWE` = Sabtu pekan lalu (tanpa `+7`) | `Main.bas:109,185` |
| **raw** | Sheet staging; named range `raw_inv`, `raw_log`, `raw_clear`, `raw_mintime`, `raw_print`, `raw_inv_records` | `Main.bas:55,93,126,184`; `Inv.cls:88` |
| **ConnStatus** | Flag global keberhasilan koneksi/statement terakhir | `Variables.bas:2`, `Query.bas:27,34,67` |
| **DSA** | Disebut di komentar `Get_Output` (`'UNTUK AUTO DSA`, `Main.bas:147`); kepanjangan tidak ada di source | `Modules/Main.bas:147` |
| **GIROCODE** | QR pembayaran EPC/SEPA (demo): `BCD/001/1/SCT/BIC/nama/IBAN/EUR…`, render di `J21` | `Modules/QRCode.bas:2632-2650` |

### 7.2 Status locator ringkas

| Nilai locator | Siapa menulis | Arti bisnis |
|---|---|---|
| `A-01-02` (atau `#A-01-02`) | `Scan.cls:19,36` | Lokasi rak fisik |
| `OUT` | `Scan.cls:20,27,53`; `Main.bas:22`; `Inv.cls` tidak | Barang keluar |
| `OUT PREPARE` | `Scan.cls:32` | Persiapan kirim (disimpan sebagai `OUT` di `Trx_Current`) |
| `RETURN` | `Main.bas:17` | Barang kembali dari OUT (kurasan) |
| `RE` | `Printing.bas:123,207` | Cetak ulang label |
| `THROW` | `Inv.cls:94` | Scrap / buang |
| `1` (kolom `Time`) | `Main.bas:214` | Penanda baris sudah diarsipkan, bukan locator |

---

## 8. Model Data / Database Access

### 8.1 Koneksi

Sistem memakai **dua file Access** di network share yang berbeda fungsi:

1. **Database transaksi & stok (`East-QR-Dump.accdb`) — via ADODB VBA:**

```vb
' Modules/Variables.bas:3
Public Const LogPath = "\\192.168.1.2\mis\qr_logistic\East-QR-Dump.accdb"

' Modules/Query.bas:13,49
strConn = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" & LogPath
```

- Tanpa DSN, UID, atau password — akses lewat share network + hak NTFS.
- `ThisWorkbook.cls:23-24` mendaftarkan `msado15.dll` dan `msador15.dll` untuk *early binding* `ADODB.Connection` / `ADODB.Recordset`.
- Path lama (nonaktif) ada di komentar `Modules/Query.bas:48`: `\\apckrmflpt001p\Man_Ops\EastProd\Automation Project\Inventory System\West-QR-Transaction.accdb`.

2. **Database master part/BOM (`BOM.accdb`) — via Excel QueryTable (`xl/connections.xml`):**

```text
Connection : DSN=MS Access Database;DBQ=\\192.168.1.2\mis\QR_LOGISTIC\BOM.accdb;
             DefaultDir=\\192.168.1.14\InjectionMolding\QR IC database;DriverId=25;
             FIL=MS Access;MaxBufferSize=2048;PageTimeout=5;
SQL        : SELECT Barcode.Part, Barcode.Description, Barcode.Color, Barcode.Qty,
                    Barcode.`From`, Barcode.To, Barcode.Packing, Barcode.Workcentre,
                    Barcode.Countpoint, Barcode.Include
             FROM `\\192.168.1.2\mis\QR_LOGISTIC\BOM.accdb`.Barcode Barcode
             ORDER BY Barcode.`From`, Barcode.Part
```

- Di-refresh ke sheet `DATABASE` (`ListObject` `database`, `DATABASE!$B$5:$K$6114`) saat `Workbook_Open` (`ThisWorkbook.cls:21`).
- **Catatan terkait BAAN ERP:** Workbook ini **tidak** terhubung langsung ke BAAN ERP (tidak ada koneksi ODBC/API/RFC ke BAAN). Kolom `Workcentre` dan `Countpoint` pada tabel `Barcode` di `BOM.accdb` merupakan terminologi manufaktur/ERP; bila data tersebut berasal dari BAAN, proses *dump*-nya terjadi di luar workbook ini.

### 8.2 Tabel & query yang direferensikan

| Objek | Sumber DB | Operasi | Lokasi |
|---|---|---|---|
| `Trx_Current` | `East-QR-Dump.accdb` | `INSERT` (scan, THROW, RE), `UPDATE → RETURN`, `SELECT MIN(Time)`, `DELETE`, `UPDATE Time=1` | `Main.bas:17,28,188,204-217`; `Printing.bas:123,207`; `Inv.cls:94` |
| `Out_Prepare` | `East-QR-Dump.accdb` | `INSERT` dengan locator `'OUT PREPARE'` | `Main.bas:45` |
| `Inventory` | `East-QR-Dump.accdb` | `SELECT Locator, Part, SUM(qty) … GROUP BY` | `Main.bas:58-60` |
| `Inventory_Throw` | `East-QR-Dump.accdb` | `SELECT *` | `Main.bas:91` |
| `Lognew` | `East-QR-Dump.accdb` | `SELECT * … ORDER BY Time Desc` | `Main.bas:123` |
| `Log` | `East-QR-Dump.accdb` | `SELECT *`; sumber `SELECT INTO` arsip | `Main.bas:164,205` |
| `Log_YYMMDD` | `East-QR-Dump.accdb` | Dinamis: `"Log_" & Format(i,"yymmdd")`; sumber & target arsip | `Main.bas:120,161,200,205` |
| `Output1` | `East-QR-Dump.accdb` | Sumber `SELECT INTO` | `Main.bas:204` |
| `Output_YYMMDD` | `East-QR-Dump.accdb` | Target `SELECT INTO` | `Main.bas:199,204` |
| `OUT` | `East-QR-Dump.accdb` | Subquery `Unique IN (SELECT OUT.Unique FROM OUT …)` | `Main.bas:209` |
| `MINX` | `East-QR-Dump.accdb` | Subquery alternatif (SQL4, dikomentari) | `Main.bas:210-212` |
| `Barcode` (`database`) | `BOM.accdb` | `SELECT` 10 kolom master ke `DATABASE!$B$5:$K$6114` | `ThisWorkbook.cls:21`, `xl/connections.xml` |

### 8.3 Struktur kolom yang dapat disimpulkan

| Tabel | Kolom (inferensi dari SQL & `table1.xml`) |
|---|---|
| `Trx_Current` | `Part` (text), `qty` (number), `Unique` (text), `Locator` (text), `Time` (number/double) |
| `Out_Prepare` | `Part`, `qty`, `Unique`, `Locator`, `Time` — urutan ini sesuai `VALUES(...)` di `Main.bas:45` |
| `Inventory` | `Locator`, `Part`, `qty` (minimal) |
| `Inventory_Throw` | minimal 4 kolom: `A=Locator`, `B=Part`, `C=qty`, `D=Unique` (dibaca `Inv.cls:89-92`) |
| `Log` / `Lognew` / `Log_YYMMDD` | `Time` + kolom lain (tidak terlihat di SQL) |
| `Output1` / `Output_YYMMDD` | `Time` + kolom lain |
| `Barcode` (`BOM.accdb`) | `Part`, `Description`, `Color`, `Qty`, `From`, `To`, `Packing`, `Workcentre`, `Countpoint`, `Include` |

### 8.4 Contoh SQL penting

```vb
' Main.bas:58-60 — pencarian stok
SQL0 = "SELECT Locator,Part, sum(qty) as sumofQty FROM Inventory WHERE " & _
       "Locator LIKE '%" & Locator & "%' AND " & _
       "Part LIKE '%" & Part & "%' group by Locator, part"

' Main.bas:17 — kurasan masuk
"UPDATE trx_current set locator = 'RETURN' where Locator='OUT' and Unique = '" & Unique & "'"

' Main.bas:28 — transaksi utama
"INSERT INTO Trx_Current VALUES('" & Part & "'," & qty & ",'" & Unique & "','" & LocDB & "'," & Tm & ")"

' Main.bas:45 — jejak OUT PREPARE
"INSERT INTO Out_Prepare VALUES('" & Part & "'," & qty & ",'" & Unique & "','OUT PREPARE'," & Tm & ")"

' Main.bas:204-205,214 — arsip mingguan
SQL1 = "SELECT [Output1].* INTO Output_<YYMMDD> FROM [Output1] WHERE Time>... AND Time<=..."
SQL2 = "SELECT [Log].*    INTO Log_<YYMMDD>    FROM [Log]    WHERE Time>... AND Time<=..."
SQL5 = "UPDATE Trx_Current SET [Time] = 1 WHERE Time >... AND Time <=..."
```

---

## 9. Daftar Lengkap Prosedur

### 9.1 `Microsoft Excel Objects/ThisWorkbook.cls`

| Prosedur | Baris | Parameter | Ringkasan |
|---|---|---|---|
| `Workbook_Open` | 11-25 | — | `On Error Resume Next`; whitelist username (`diancahw`, `rianput1`, `personal`) → selain itu `xlReadOnly`; refresh `Range("database").ListObject.QueryTable`; tambah referensi `msado15.dll` & `msador15.dll` |

### 9.2 `Microsoft Excel Objects/Scan.cls`

| Prosedur | Baris | Ringkasan |
|---|---|---|
| `Worksheet_Change(ByVal Target As Range)` | 10-79 | Guard sheet harus terproteksi (`ProtectContents = False → Exit`); paksa calculation automatic; `Unprotect`; klasifikasi input; tulis pending; `Protect` |

Cabang parsing:

| Pola input | Baris | Aksi |
|---|---|---|
| `Left(Target,1) = "#"` | 17-20 | `scan_locator = Right(Target, Len-1)`; normalisasi `OUT.` → `OUT` |
| `Target = "KURASAN-IN"` | 22-23 | `scan_mode = "K"` |
| `Target = "N-OUT"` | 25-28 | `scan_locator = "OUT"`, `scan_mode = ""` |
| `UCase(Trim(Replace(Replace(Target,"-"," "),"_"," "))) = "OUT PREPARE"` | 30-33 | `scan_locator = "OUT PREPARE"`, mode kosong |
| 2 karakter `-` dan `Len(Target) < 20` | 35-36 | `scan_locator = Target` |
| 2 karakter `.` dan locator sudah ada | 37-59 | Parse tiket `Part.qty.Unique`, tulis ke `scan_pending`, tangani `NA` |

Penulisan pending (`Scan.cls:45-50`):

```
scan_pending.Offset( 0, 0) = Locator
scan_pending.Offset(-1, 1) = Part
scan_pending.Offset(-1, 2) = Desc
scan_pending.Offset(-1, 3) = qty
scan_pending.Offset(-1, 4) = Unique
scan_pending.Offset(-1,-1) = scan_mode
```

> Asimetri `Offset(0,0)` untuk Locator vs `Offset(-1,…)` untuk field lain perlu diverifikasi ke definisi `scan_pending` di workbook asli. Kode lama yang dikomentari (`Scan.cls:63-67`) memakai `Offset(-1,0)` untuk Locator.

### 9.3 `Microsoft Excel Objects/Inv.cls`

| Prosedur | Baris | Ringkasan |
|---|---|---|
| `Search_Part()` | 10-22 | `EnableEvents=False`; warnai `shape_part` aktif (`Accent4`), `shape_locator` netral; `inv_mode="P"`; `Get_INV "", inv_search`; protect + events on |
| `Search_Loc()` | 24-37 | Kebalikan: `shape_locator` aktif; `inv_mode="L"`; `Get_INV inv_search, ""` |
| `Worksheet_SelectionChange(ByVal Target As Range)` | 40-67 | Jika `Target.Row > 9`, kolom B:E, dan `CountA(Selection)>0`: tampilkan `shape_border` (B sampai sebelum F, tinggi per baris × jumlah sel) + `shape_throw` di kolom F; selain itu sembunyikan |
| `Throw_INV()` | 69-113 | Konfirmasi `MsgBox` (default **No**); refresh lot via `Get_INV_Unique`; untuk tiap baris terpilih, pecah `totalqty` menjadi lot per `Unique` dari sheet `raw`; `INSERT … 'THROW'`; refresh pencarian |

### 9.4 `Modules/Main.bas`

| Prosedur | Baris | Parameter | Ringkasan |
|---|---|---|---|
| `submit()` | 2-38 | — | Loop `scan_records`, baca `scan_upload`, UPDATE `RETURN`, hitung `Tm` sekali, tangani OUT PREPARE, INSERT `Trx_Current`, hapus baris pending |
| `IsOutPrepare(ByVal Loc)` | 40-42 | Loc | `UCase(Trim(CStr(Loc))) = "OUT PREPARE"` |
| `Write_OutPrepare(Part, qty, Unique, Tm As Double)` | 44-47 | 4 | INSERT ke `Out_Prepare`; return `ConnStatus` |
| `Get_INV(Locator, Part)` | 49-79 | 2 | SQL `LIKE` + `GROUP BY` → `raw_inv`; salin `inv_formulas` → `inv_results`; *freeze* jadi nilai; update teks `shape_total` |
| `Get_INV_Unique(Locator, Part)` | 82-97 | 2 (abaikan) | `SELECT * FROM Inventory_Throw` → `raw_inv` |
| `Get_LOG()` | 99-144 | — | Hitung `ThisWE/WEfrom/WEto`; loop Sabtu per 7 hari; pilih `Log_YYMMDD` atau `Lognew`; `raw_log` → `log_results`; AutoFilter + protect |
| `Get_Output()` | 146-180 | — | `'UNTUK AUTO DSA`; pilih `Log_YYMMDD` atau `Log`; `raw_log` → `log_results` |
| `Archive_Data()` | 182-220 | — | `MIN(Time)`; cek `ConnStatus`; hitung `LastWE`/`MinWE`; `SELECT INTO Output_/Log_YYMMDD`, `DELETE`, `UPDATE Time=1`; `Run_SQLMulti` |

### 9.5 `Modules/Variables.bas`

| Item | Baris | Ringkasan |
|---|---|---|
| `Public ConnStatus As Boolean` | 2 | Status koneksi/statement terakhir |
| `Public Const LogPath` | 3 | Path UNC database Access |
| `Click_Scan()` | 5-17 | Navigasi ke `SCAN` + `scan_log` |
| `Click_Inv()` | 19-30 | Navigasi ke `INV` |
| `Click_Log()` | 32-43 | Navigasi ke `LOG` dengan `AllowFiltering:=True` |
| `Click_Print()` | 45-56 | Navigasi ke `PRINT` |

### 9.6 `Modules/Query.bas`

| Fungsi | Baris | Ringkasan |
|---|---|---|
| `Run_SQL(SqlCommand As String, Optional SqlResult As Range)` | 2-36 | `ADODB.Connection` + `Recordset`, `adOpenDynamic/adLockOptimistic`, `CopyFromRecordset` bila `SqlResult` ada; `ConnStatus=True/False`. Return value tidak pernah diisi |
| `Run_SQLMulti(SQL1…SQL5)` | 38-76 | Sama, tapi beberapa `.Open` berurutan pada satu recordset; **handler error dinonaktifkan** (`' On Error GoTo failconn`, baris 40) |

### 9.7 `Modules/Printing.bas`

| Prosedur | Baris | Ringkasan |
|---|---|---|
| `Print_Mode()` | 3-32 | Toggle `shape_mode` `normal` ↔ `recreate`; tulis `print_mode`; warna theme |
| `Print_CustomQty()` | 34-67 | Toggle `shape_custom` `off` ↔ `on`; `print_custom`; buka kunci `print_custom_area` saat on, **hapus isinya** saat off |
| `Print_Thermal()` | 69-155 | Set printer EPSON; loop `print_copy_area`; buat `Unique`; QR di `paper!N6`; `PrintOut` per label; INSERT `RE` bila recreate; reset toggle |
| `Print_A4()` | 157-277 | Sama, tapi qty dari `Offset(0,7)`/`Offset(0,9)`; 12 slot; salin QR jadi Picture `A4_<n>`; cetak tiap 12 |
| `DeleteShapes()` | 279-284 | Hapus shape dengan nama mengandung `A4_` |
| `DeleteShapes_Origin()` | 286-291 | Hapus shape yang **tidak** mengandung `A4_` |
| `FindPrinter(ByVal PrinterName)` | 299-324 | Baca registry WMI `StdRegProv`, kembalikan `"nama on port"`; `""` bila tidak ketemu |
| `Macro5()` | 327-330 | Hanya `Application.StatusBar = False` |

### 9.8 `Modules/QRCode.bas` (API publik utama)

| Prosedur | Baris (file) | Ringkasan |
|---|---|---|
| `ahsgdasd()` | 24-27 | Test: render `BCP36-9991.100.180417.0001` ke `paper!C4` |
| `Init()` | 29-31 | Deteksi Excel vs LibreOffice via `VarType(Asc("A")) = 2` |
| `EncodeBarcode(ShIx, xAddr, code, pbctype, [pgraficky], [pparams], [pzones])` | 39-89 | Facade: pilih encoder + renderer; return string bila `graficky=0` |
| `AscL(s)` | 91-93 | `AscW` di Excel, `Asc` di Calc |
| `bc_25I(chaine$, [zones%])` | 95-124 | Interleaved 2 of 5 |
| `bc_Code39(chaine$, [params%], [zones%])` | 126-183 | Code 39 / extended |
| `bc_EAN(chaine$, [params%], [zones%])` | 185-297 | EAN-13/8, UPC-A/E |
| `bc_Code128(chaine$, [params%], [zones%])` | 299-470 | Code 128 subset A/B/C |
| `dmx_place`, `dmx_placebyte`, `dmx_can_put`, `dmx_rs`, `dmx_gen` | 472-1006 | DataMatrix + Reed–Solomon GF(256) `0x12D` |
| `qr_rs`, `bb_putbits`, `qr_numbits`, `qr_bch_calc`, `qr_params`, `qr_bit`, `qr_mask`, `qr_fill`, `qr_xormask`, `qr_gen` | 1008-1974 | QR ISO/IEC 18004 v1–40, RS `0x11D`, BCH, 8 mask + penalty |
| `bc_2D(ShIx, xAddr, xBC)` | 1976-2110 | Renderer 2D LibreOffice/UNO |
| `bc_1D(ShIx, xAddr, xBC)` | 2112-2218 | Renderer 1D LibreOffice/UNO |
| `bc_2Dms(xBC, [xNam])` | 2220-2351 | Renderer 2D Excel (dipakai sebagai UDF dari sel) |
| `bc_1Dms(xBC)` | 2353-2449 | Renderer 1D Excel (hanya jika `Application.Caller` bertipe `Range`) |
| `Test_RenderQRCode()` | 2452-2454 | Smoke test `"Hello World"` di `A2` |
| `RenderQRCode(workSheetName, cellLocation, textValue, [s_param], [addLabel])` | 2457-2504 | Entry point utama: `qr_gen` → `DrawQRCode` → paksa 55×55 → opsional label |
| `DrawQRCode(xBC, workSheetName, rangeName, [xNam])` | 2506-2630 | Gambar matriks ASCII sebagai kumpulan `Shape` persegi hitam + background putih |
| `Create_GIROCODE_QR()` | 2632-2650 | Demo QR pembayaran EPC ke `J21` |

### 9.9 Lainnya

| Item | Baris | Ringkasan |
|---|---|---|
| `Module1.Macro1()` | `Modules/Module1.bas:2-31` | Macro recorder: ubah teks & font `shape_total` jadi `"sgsd"` |
| `Module1.asgdhas()` | `Modules/Module1.bas:33-36` | Tulis `"ghj"` lalu `"hello"` ke `shape_total` |
| `Module2.ExportAllVBA()` | `Modules/Module2.bas:15-88` | Ekspor seluruh komponen VBA + `_INDEX.txt` + `_PROCEDURES.txt` |
| `Module2.ListProcs` | `Modules/Module2.bas:90-111` | Helper daftar prosedur |
| `Module2.SheetNameByCodeName` | `Modules/Module2.bas:113-123` | Helper code name → nama tab |
| `Module2.MakeDir` | `Modules/Module2.bas:125-127` | Helper buat folder |
| `DatePicker` events | `Forms/DatePicker.frm:22-348` | Lihat daftar lengkap di [9.10](#910-userform-datepicker) |

### 9.10 UserForm DatePicker

**Deklarasi form:** `Public FirstDate As Date`, `Public LastDate As Date` (`Forms/DatePicker.frm:19-20`).

| Event | Baris file | Perilaku |
|---|---:|---|
| `cmbMonth_Change` | 22-24 | `txtAway.SetFocus` |
| `cmbMonth_DropButtonClick` | 26-33 | `FirstDate = DateSerial(CInt(cmbYear.List(cmbYear.ListIndex)), cmbMonth.ListIndex + 1, 1)`; `rawDate = FirstDate + 31`; `LastDate = DateSerial(Year(rawDate), Month(rawDate), 1)`; `SetDate` |
| `cmbYear_Click` | 35-37 | `txtAway.SetFocus` |
| `cmbYear_DropButtonClick` | 39-46 | Sama seperti `cmbMonth_DropButtonClick` |
| `Label2_Click` | 48-50 | Kosong |
| `lbl1_Click` | 52-56 | `DateSel = FirstDate - Weekday(FirstDate) + 1` → `Unload Me` |
| `lbl2_Click` | 57-61 | `DateSel = FirstDate - Weekday(FirstDate) + 2` → `Unload Me` |
| `lbl3_Click` | 62-66 | `DateSel = FirstDate - Weekday(FirstDate) + 3` → `Unload Me` |
| `lbl4_Click` | 67-71 | `DateSel = FirstDate - Weekday(FirstDate) + 4` → `Unload Me` |
| `lbl5_Click` | 72-76 | `DateSel = FirstDate - Weekday(FirstDate) + 5` → `Unload Me` |
| `lbl6_Click` | 77-81 | `DateSel = FirstDate - Weekday(FirstDate) + 6` → `Unload Me` |
| `lbl7_Click` | 82-86 | `DateSel = FirstDate - Weekday(FirstDate) + 7` → `Unload Me` |
| `lbl8_Click` | 87-91 | `DateSel = FirstDate - Weekday(FirstDate) + 8` → `Unload Me` |
| `lbl9_Click` | 92-96 | `DateSel = FirstDate - Weekday(FirstDate) + 9` → `Unload Me` |
| `lbl10_Click` | 97-101 | `DateSel = FirstDate - Weekday(FirstDate) + 10` → `Unload Me` |
| `lbl11_Click` | 102-106 | `DateSel = FirstDate - Weekday(FirstDate) + 11` → `Unload Me` |
| `lbl12_Click` | 107-111 | `DateSel = FirstDate - Weekday(FirstDate) + 12` → `Unload Me` |
| `lbl13_Click` | 112-116 | `DateSel = FirstDate - Weekday(FirstDate) + 13` → `Unload Me` |
| `lbl14_Click` | 117-121 | `DateSel = FirstDate - Weekday(FirstDate) + 14` → `Unload Me` |
| `lbl15_Click` | 122-126 | `DateSel = FirstDate - Weekday(FirstDate) + 15` → `Unload Me` |
| `lbl16_Click` | 127-131 | `DateSel = FirstDate - Weekday(FirstDate) + 16` → `Unload Me` |
| `lbl17_Click` | 132-136 | `DateSel = FirstDate - Weekday(FirstDate) + 17` → `Unload Me` |
| `lbl18_Click` | 137-141 | `DateSel = FirstDate - Weekday(FirstDate) + 18` → `Unload Me` |
| `lbl19_Click` | 142-146 | `DateSel = FirstDate - Weekday(FirstDate) + 19` → `Unload Me` |
| `lbl20_Click` | 147-151 | `DateSel = FirstDate - Weekday(FirstDate) + 20` → `Unload Me` |
| `lbl21_Click` | 152-156 | `DateSel = FirstDate - Weekday(FirstDate) + 21` → `Unload Me` |
| `lbl22_Click` | 157-161 | `DateSel = FirstDate - Weekday(FirstDate) + 22` → `Unload Me` |
| `lbl23_Click` | 162-166 | `DateSel = FirstDate - Weekday(FirstDate) + 23` → `Unload Me` |
| `lbl24_Click` | 167-171 | `DateSel = FirstDate - Weekday(FirstDate) + 24` → `Unload Me` |
| `lbl25_Click` | 172-176 | `DateSel = FirstDate - Weekday(FirstDate) + 25` → `Unload Me` |
| `lbl26_Click` | 177-181 | `DateSel = FirstDate - Weekday(FirstDate) + 26` → `Unload Me` |
| `lbl27_Click` | 182-186 | `DateSel = FirstDate - Weekday(FirstDate) + 27` → `Unload Me` |
| `lbl28_Click` | 187-191 | `DateSel = FirstDate - Weekday(FirstDate) + 28` → `Unload Me` |
| `lbl29_Click` | 192-196 | `DateSel = FirstDate - Weekday(FirstDate) + 29` → `Unload Me` |
| `lbl30_Click` | 197-201 | `DateSel = FirstDate - Weekday(FirstDate) + 30` → `Unload Me` |
| `lbl31_Click` | 202-206 | `DateSel = FirstDate - Weekday(FirstDate) + 31` → `Unload Me` |
| `lbl32_Click` | 207-211 | `DateSel = FirstDate - Weekday(FirstDate) + 32` → `Unload Me` |
| `lbl33_Click` | 212-216 | `DateSel = FirstDate - Weekday(FirstDate) + 33` → `Unload Me` |
| `lbl34_Click` | 217-221 | `DateSel = FirstDate - Weekday(FirstDate) + 34` → `Unload Me` |
| `lbl35_Click` | 222-226 | `DateSel = FirstDate - Weekday(FirstDate) + 35` → `Unload Me` |
| `lbl36_Click` | 227-231 | `DateSel = FirstDate - Weekday(FirstDate) + 36` → `Unload Me` |
| `lbl37_Click` | 232-236 | `DateSel = FirstDate - Weekday(FirstDate) + 37` → `Unload Me` |
| `lbl38_Click` | 237-241 | `DateSel = FirstDate - Weekday(FirstDate) + 38` → `Unload Me` |
| `lbl39_Click` | 242-246 | `DateSel = FirstDate - Weekday(FirstDate) + 39` → `Unload Me` |
| `lbl40_Click` | 247-251 | `DateSel = FirstDate - Weekday(FirstDate) + 40` → `Unload Me` |
| `lbl41_Click` | 252-256 | `DateSel = FirstDate - Weekday(FirstDate) + 41` → `Unload Me` |
| `lbl42_Click` | 257-261 | `DateSel = FirstDate - Weekday(FirstDate) + 42` → `Unload Me` |
| `lblNext_Click` | 263-269 | `FirstDate = DateSerial(Year(FirstDate+31), Month(FirstDate+31), 1)`; hitung ulang `LastDate`; `SetDate`; `lblMain.Caption = Format(FirstDate, "mmmm, yyyy")` |
| `lblNext_MouseDown` | 271-273 | `ForeColor = RGB(255,192,0)` |
| `lblNext_MouseUp` | 275-277 | `ForeColor = vbWhite` |
| `lblPrev_Click` | 279-285 | `FirstDate = DateSerial(Year(FirstDate-1), Month(FirstDate-1), 1)`; hitung ulang `LastDate`; `SetDate`; update caption |
| `lblPrev_MouseDown` | 287-289 | `ForeColor = RGB(255,192,0)` |
| `lblPrev_MouseUp` | 291-293 | `ForeColor = vbWhite` |
| `lblToday_Click` | 295-298 | `DateSel = Date` → `Unload Me` |
| `lblToday_MouseDown` | 300-302 | `ForeColor = RGB(255,192,0)` |
| `lblToday_MouseUp` | 304-306 | `ForeColor = vbWhite` |
| `UserForm_Initialize` | 308-323 | Caption bulan berjalan; `DateSel = 0`; BackColor `RGB(89,89,89)`; `FirstDate` tanggal 1 bulan ini; `LastDate` tanggal 1 bulan depan; `SetDate`; `lblToday.Caption = "Today (" & Format(Date,"dd-mmm-yy") & ")"` |
| `SetDate` | 325-348 | Loop `i = 1 To 42`: `d = FirstDate - Weekday(FirstDate) + i`; di luar bulan → abu-abu, hari ini → kuning, lainnya putih; caption `Format(d, "d")`; `imgOval.Visible = False` |

**Catatan:** `DateSel`, `rawDate`, dan `i` tidak dideklarasikan di form maupun modul lain; tidak ada `DatePicker.Show` di seluruh proyek. Tanggal pilihan dengan demikian tidak pernah sampai ke `log_from`/`log_to`.

---

## 10. Katalog Fitur

### F-01 — Startup & kontrol akses

- **Sumber:** `Microsoft Excel Objects/ThisWorkbook.cls:11-25`
- **Input:** `Environ("username")` Windows.
- **Aturan:** hanya `diancahw`, `rianput1`, `personal` (case-insensitive) yang mendapat workbook editable; user lain otomatis `xlReadOnly`.
- **Efek lain:** refresh sinkron `ListObject` `database`; daftarkan referensi ADO.
- **Error handling:** `On Error Resume Next` menyelubungi seluruh prosedur — kegagalan refresh/register referensi tidak terlihat.

### F-02 — Navigasi satu panel aktif

- **Sumber:** `Modules/Variables.bas:5-56`
- **Perilaku:** sheet `raw` dipakai sebagai "sheet penyangga" agar Excel mengizinkan sheet aktif disembunyikan; sheet tujuan diproteksi setelah aktif.
- **Risiko:** jika error di tengah, workbook bisa tanpa sheet terlihat.

### F-03 — Scan QR / barcode

- **Sumber:** `Microsoft Excel Objects/Scan.cls:10-79`
- **Input:** nilai sel yang berubah di sheet `SCAN`.
- **Output:** baris pending di `scan_pending` + nilai `scan_locator` / `scan_mode`.
- **Guard:** hanya jalan ketika sheet dalam keadaan **terproteksi** (`ProtectContents = True`). Artinya scanner mengetik ke area input yang tidak dikunci pada sheet yang diproteksi.
- **Format tiket:** `Part.qty.Unique` — parser memakai posisi titik (`InStr`), bukan `Split`, sehingga `Unique` boleh mengandung titik (contoh `180417.0001`).
- **Mode khusus:** `KURASAN-IN`, `N-OUT`, `OUT PREPARE`, `#<locator>`, `<xx>-<yy>-<zz>`, `NA`.
- **Tidak ada SQL di handler ini:** INSERT lama sudah dikomentari (`Scan.cls:60-73`); penulisan DB terjadi di `submit()`.

### F-04 — Submit transaksi

- **Sumber:** `Modules/Main.bas:2-38`
- **Input:** `scan_records` (jumlah baris), `scan_upload` (5 kolom), `B10` (mode kurasan), `scan_delete`.
- **Langkah per baris:**
  1. Baca `Locator, Part, Desc, qty, Unique` dari `scan_upload.Offset(0,0..4)`.
  2. Jika `Range("B10") = "K"` → `UPDATE trx_current SET locator='RETURN' WHERE Locator='OUT' AND Unique=…`.
  3. `Tm = CDbl(Now)` **dihitung sekali** untuk konsistensi dua tabel.
  4. `isPrp = IsOutPrepare(Locator)`; `LocDB = IIf(isPrp, "OUT", Locator)`.
  5. Jika out-prepare, `Write_OutPrepare(...)` **dulu**, baru INSERT `Trx_Current`.
  6. Jika `ConnStatus` masih True → `scan_delete.Delete Shift:=xlUp`.
  7. Akhir: `scan_mode = ""`, `Scan.Protect`.
- **Tidak ada MsgBox sukses/gagal** — kegagalan hanya membuat baris pending tidak terhapus.

### F-05 — Pencarian stok (INV)

- **Sumber:** `Inv.cls:10-37` + `Main.bas:49-79`
- **Dua mode:** `P` = cari Part, `L` = cari Locator; shape yang aktif diwarnai `msoThemeColorAccent4`.
- **Query:** `LIKE '%…%'` pada `Inventory`, `GROUP BY Locator, Part`, `SUM(qty)`.
- **Tampilan:** hasil SQL masuk `raw_inv` → `inv_formulas` disalin ke `inv_results` → di-*freeze* jadi nilai → `shape_total` diisi dari `inv_total`.
- **Seleksi baris:** `Inv.cls:40-67`; tombol THROW mengambang muncul di samping baris > 9, kolom B:E.

### F-06 — THROW / scrap stok

- **Sumber:** `Inv.cls:69-113` + `Main.bas:82-97`
- **Konfirmasi:** `MsgBox "Confirm THROW these items?", vbCritical + vbYesNo + vbDefaultButton2` → default **No**.
- **Logika:** untuk tiap baris terpilih, baca `totalqty` (kolom E), lalu iterate lot di `raw` mulai baris 11 (`A=Locator`, `B=Part`, `C=qty`, `D=Unique`) sampai `cumqty = totalqty`.
- **Hasil:** `INSERT INTO Trx_Current VALUES(Part, qty, Unique, 'THROW', CDbl(Now))`.
- **Tidak ada notifikasi akhir**; langsung refresh pencarian.

### F-07 — Log & Output

- **Sumber:** `Modules/Main.bas:99-180`
- **`Get_LOG`:** tanggal `log_from`/`log_to` dibulatkan ke Sabtu; loop per minggu; tabel `Log_YYMMDD` untuk minggu lampau, `Lognew` untuk minggu berjalan; hasil ke `raw_log` → `log_results`; sheet `LOG` diproteksi dengan `AllowFiltering:=True`.
- **`Get_Output`:** untuk "AUTO DSA"; memilih `Log_YYMMDD` atau `Log` berdasarkan `log_from < ThisWE - 7`.

### F-08 — Arsip mingguan

- **Sumber:** `Modules/Main.bas:182-220`
- **Pemicu waktu:** `LastWE = Date - Weekday(Date, vbSunday)` (Sabtu pekan lalu).
- **Deteksi:** `SELECT MIN(Time) FROM Trx_Current WHERE Time > 1`.
- **Guard koneksi:** satu-satunya `MsgBox` di `Main.bas`: `"Koneksi server terputus. Coba lagi nanti."`
- **Eksekusi bila `raw_mintime <= LastWE`:**
  1. `SELECT Output1.* INTO Output_<MinWE>`
  2. `SELECT Log.* INTO Log_<MinWE>`
  3. `DELETE Trx_Current` untuk `Unique` yang sudah punya `OUT` di pekan itu (subquery `OUT`)
  4. `UPDATE Trx_Current SET Time = 1` untuk sisa baris di pekan itu
  5. `Run_SQLMulti SQL1, SQL2, SQL3, SQL5` (variabel `SQL5` dikirim pada posisi argumen ke-4 `SQL4`)

### F-09 — Cetak label thermal

- **Sumber:** `Modules/Printing.bas:69-155`
- **Printer:** `FindPrinter("EPSON TM-T88V Receipt")`; printer lama disimpan dan dikembalikan.
- **Input:** `print_count`, `print_copy_area` (kolom 0 = jumlah copy, +1 = part, +2 harus tidak kosong), `paper_qty` dari sheet, `print_mode`, `print_custom`.
- **Per label:** `Unique` baru → `QRstring` → `RenderQRCode "Paper","N6",QRstring` → `paper_unique = Unique` → `PrintOut Copies:=1` → `DeleteShapes`.
- **Mode `recreate`:** INSERT `Trx_Current(..., 'RE', CDbl(Now - Second(Now)/86400))` (detik dibuang).
- **Progress:** `print_post` = nomor baris; `StatusBar = "Print remaining(s) : " & PrintLeft`.
- **Selesai:** kembalikan printer, sembunyikan `paper`, aktifkan `PRINT`, reset toggle, protect.

### F-10 — Cetak label A4 (12-up)

- **Sumber:** `Modules/Printing.bas:157-277`
- **Qty:** `cel.Offset(0,7)` bila `print_custom="off"`, `cel.Offset(0,9)` bila `"on"`.
- **Audit:** `raw_print` diisi `Part` dan `qty` per label.
- **Slot 12 per halaman:**

| `a Mod 12` | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cell | N4 | AJ4 | BF4 | N14 | AJ14 | BF14 | N24 | AJ24 | BF24 | N34 | AJ34 | BF34 |

- ** Teknik:** QR dirender sekali di `A1`, group shape disalin dan ditempel sebagai `Picture` bernama `A4_<n>` ke slot; teks tambahan: prefix 6 char di `Offset(0,6)`, 14 digit timestamp di `Offset(4,0)`.
- **Cetak:** saat `a Mod 12 = 0` atau `a = print_count`; halaman terakhir boleh partial.
- **Tidak ada pergantian printer** — memakai `ActivePrinter` saat itu.

### F-11 — Mesin QR / barcode

- **Sumber:** `Modules/QRCode.bas` (2653 baris).
- **Didukung:** QR (v1–40, ECC M/L/Q/H), DataMatrix, Code 128, Code 39, EAN/UPC, Interleaved 2 of 5.
- **Rendering:** `Shape` persegi hitam di atas background putih, dikelompokkan; QR dipaksa 55×55 poin oleh `RenderQRCode`.
- **Nama shape:** `BC$<KOLOM>$<BARIS>#GR`, `#BK`, `#BR<n>`, `<GR>_Label`.
- **Detail:** lihat [Bab 12](#12-mesin-barcode--qr).

### F-12 — DatePicker (tidak aktif)

- **Sumber:** `Forms/DatePicker.frm`
- **Kalender:** 42 label = 6 minggu × 7 hari, minggu mulai Minggu; bulan/tahun via `cmbMonth`/`cmbYear`; navigasi `lblPrev`/`lblNext`/`lblToday`.
- **Hasil:** `DateSel` ditulis di event `lbl*_Click` lalu `Unload Me`.
- **Masalah:** `DateSel` tidak dideklarasikan, tidak ada caller `DatePicker.Show`, dan tidak ada yang membaca `DateSel` di file lain. Kaitan yang diduga: `log_from`/`log_to` (`Main.bas:110-111`).

### F-13 — Ekspor VBA

- **Sumber:** `Modules/Module2.bas:15-88`
- **Fungsi:** menghasilkan folder `VBA_Export_<timestamp>` berisi struktur VBE + `_INDEX.txt` + `_PROCEDURES.txt`; membuka Explorer.
- Ini adalah alasan folder ini ada.

---

## 11. Flow End-to-End

### 11.1 Membuka workbook

```mermaid
sequenceDiagram
    participant U as User
    participant WB as ThisWorkbook
    participant DB as Access .accdb
    U->>WB: Buka workbook
    WB->>WB: On Error Resume Next
    WB->>WB: Baca Environ("username")
    alt bukan whitelist
        WB->>WB: ChangeFileAccess xlReadOnly
    end
    WB->>DB: Refresh ListObject "database" (BackgroundQuery:=False)
    WB->>WB: AddFromFile msado15.dll, msador15.dll
    U->>U: Klik tombol navigasi (Click_Scan/Inv/Log/Print)
```

### 11.2 Scan → Submit

```mermaid
sequenceDiagram
    participant S as Scanner
    participant SC as Sheet SCAN
    participant M as Main.submit
    participant Q as Query.Run_SQL
    participant DB as Trx_Current / Out_Prepare

    S->>SC: Ketik "#A-01-02" / "OUT PREPARE" / "KURASAN-IN"
    SC->>SC: Set scan_locator / scan_mode
    S->>SC: Ketik "BCP36-9991.100.180417.0001"
    SC->>SC: Parse Part, qty, Unique
    SC->>SC: Tulis baris pending scan_pending
    Note over SC: submit() dipicu tombol (tidak ada caller di teks)
    SC->>M: submit()
    loop i = 1 .. scan_records
        M->>M: Baca scan_upload Offset(0,0..4)
        opt B10 = "K"
            M->>DB: UPDATE trx_current SET locator='RETURN' (by Unique)
        end
        M->>M: Tm = CDbl(Now); isPrp = IsOutPrepare(Locator)
        opt OUT PREPARE
            M->>DB: INSERT Out_Prepare (dulu)
        end
        M->>DB: INSERT Trx_Current(Part,qty,Unique,LocDB,Tm)
        opt ConnStatus = True
            M->>M: scan_delete.Delete Shift:=xlUp
        end
    end
    M->>M: scan_mode = ""; Scan.Protect
```

### 11.3 Cari stok → THROW

```mermaid
flowchart TD
    A["Klik Search Part / Search Locator"] --> B["Set inv_mode = P / L"]
    B --> C["Main.Get_INV: SQL LIKE + GROUP BY → raw_inv"]
    C --> D["inv_formulas → inv_results → freeze values"]
    D --> E["shape_total = inv_total"]
    E --> F["User pilih baris (baris > 9, kolom B:E)"]
    F --> G["SelectionChange: tampilkan border + tombol THROW"]
    G --> H{"Klik THROW?"}
    H -->|No| I["Exit"]
    H -->|Yes| J["Get_INV_Unique: SELECT * FROM Inventory_Throw → raw"]
    J --> K["Untuk tiap baris: baca totalqty (kolom E)"]
    K --> L["Loop lot di A11/B11/C11/D11 sampai cumqty = totalqty"]
    L --> M["INSERT Trx_Current(...,'THROW',CDbl(Now))"]
    M --> N["Refresh Search_Part / Search_Loc"]
```

### 11.4 Arsip mingguan

```mermaid
flowchart TD
    A["Archive_Data"] --> B["raw_mintime.ClearContents"]
    B --> C["SELECT MIN(Time) FROM Trx_Current WHERE Time>1"]
    C --> D{"ConnStatus = False?"}
    D -->|Ya| E["MsgBox 'Koneksi server terputus...' → Exit"]
    D -->|Tidak| F["MinWE = Sabtu dari transaksi tertua"]
    F --> G{"raw_mintime <= LastWE?"}
    G -->|Tidak| H["Selesai"]
    G -->|Ya| I["SQL1: SELECT Output1.* INTO Output_YYMMDD"]
    I --> J["SQL2: SELECT Log.* INTO Log_YYMMDD"]
    J --> K["SQL3: DELETE Trx_Current untuk Unique yang sudah OUT"]
    K --> L["SQL5: UPDATE Trx_Current SET Time=1"]
    L --> M["Run_SQLMulti SQL1, SQL2, SQL3, SQL5"]
```

### 11.5 Cetak thermal

```mermaid
flowchart TD
    A["Print_Thermal"] --> B{"print_count = 0?"}
    B -->|Ya| C["Exit"]
    B -->|Tidak| D["Simpan ActivePrinter → FindPrinter('EPSON TM-T88V Receipt')"]
    D --> E["Paper.Visible; CompName = Right(computername,6)"]
    E --> F["Loop print_copy_area, hanya cel>0 & Offset(0,2) tidak kosong"]
    F --> G["Loop i = 1 .. cel"]
    G --> H["Buat Unique; QRstring = Part.Qty.Unique"]
    H --> I["RenderQRCode 'Paper','N6'"]
    I --> J["PrintOut Copies:=1"]
    J --> K{"print_mode = recreate?"}
    K -->|Ya| L["INSERT Trx_Current(...,'RE',timestamp tanpa detik)"]
    K -->|Tidak| M["PrintLeft--; StatusBar; DeleteShapes"]
    L --> M
    M --> N{"masih ada?"}
    N -->|Ya| G
    N -->|Tidak| O["Kembalikan printer; sembunyikan paper; reset toggle; protect"]
```

### 11.6 Cetak A4

```mermaid
flowchart TD
    A["Print_A4"] --> B["raw_clear.ClearContents; PaperA4.Visible"]
    B --> C["Loop copy; part = cel.Offset(0,1)"]
    C --> D{"print_custom?"}
    D -->|off| E["qty = cel.Offset(0,7)"]
    D -->|on| F["qty = cel.Offset(0,9)"]
    E --> G["raw_print ← Part,qty; buat Unique; QRstring"]
    F --> G
    G --> H{"recreate?"}
    H -->|Ya| I["INSERT ... 'RE'"]
    H -->|Tidak| J["Pilih CellLoc dari a Mod 12 (N4…BF34)"]
    I --> J
    J --> K["RenderQRCode 'PaperA4','A1' → group BC$A$1#GR"]
    K --> L["Copy group → Paste sebagai Picture 'A4_n' di CellLoc"]
    L --> M["Tulis prefix 6 char & suffix 14 digit; DeleteShapes_Origin"]
    M --> N{"a Mod 12 = 0 atau a = print_count?"}
    N -->|Ya| O["PrintOut; b++; hapus Picture A4_"]
    N -->|Tidak| P["a++"]
    O --> P
    P --> Q{"masih ada?"}
    Q -->|Ya| C
    Q -->|Tidak| R["Sembunyikan paperA4; reset toggle; protect"]
```

### 11.7 Render QR

```mermaid
flowchart TD
    A["RenderQRCode(sheet, cell, text, s_param, addLabel)"] --> B["qr_gen(text, s_param)"]
    B --> B1["qr_params: pilih versi & ECC dari kapasitas"]
    B1 --> B2["bb_putbits + qr_rs (GF 0x11D)"]
    B2 --> B3["qr_fill + qr_mask + qr_xormask (8 mask, penalty)"]
    B3 --> C["Matrix ASCII: karakter 'a'..'p' = blok 2×2 modul"]
    C --> D["DrawQRCode: hapus group lama, background putih, persegi hitam per sub-blok"]
    D --> E["Group shape = BC$<col>$<row>#GR"]
    E --> F["RenderQRCode: Width=Height=55"]
    F --> G{"addLabel?"}
    G -->|Ya| H["Textbox <GR>_Label, Arial 9, di Left+35"]
    G -->|Tidak| I["Selesai"]
    H --> I
```

---

## 12. Mesin Barcode / QR

### 12.1 Provenansi & lisensi (`Modules/QRCode.bas:3-12`)

| Aspek | Keterangan |
|---|---|
| Lisensi | MIT |
| Copyright | 2013 Madeta a.s., Jiri Gabriel |
| Terjemahan komentar | JonasHeidelberg (dari bahasa Ceko, via online translator) |
| Bug fix `qr_gen` | JonasHeidelberg — StackOverflow 41404226, GitHub `witwall/barcode-vba-macro-only` issue #1 & #4 |
| `RenderQRCode` / `DrawQRCode` | Patratacus — StackOverflow 16143331 |
| PDF417 | **Tidak diimplementasi** (hanya disebut di URL provenansi) |

### 12.2 Simbologi & parameter `EncodeBarcode`

| `pbctype` | Simbologi | `params` | Renderer |
|---:|---|---|---|
| 0 / lain | Code 128 | `1=A`, `2=B`, `3=C` (subset awal) | `bc_1Dms` (Excel) / `bc_1D` (Calc) |
| 1 | EAN-13/8, UPC-A/E | `1..4` = tipe; `+8` = hitung checksum | 1D |
| 2 | Interleaved 2 of 5 | — | 1D |
| 3 | Code 39 | extended `0=auto,1=selalu,2=mati`; `+4` checksum (komentar di baris 59 menyebut `+7`) | 1D |
| 50 | DataMatrix | `1` = paksa ASCII | `bc_2Dms` / `bc_2D` |
| 51 | QR Code | `0=M, 1=L, 2=Q, 3=H` → `"mode=" & Mid("MLQH",(params Mod 4)+1,1)` | 2D |

Catatan `Modules/QRCode.bas:35-38` merangkum arti argumen: konten, tipe, output (grafik=1/font=0), parameter, lebar quiet zone.

### 12.3 Opsi `qr_gen`

| Opsi | Nilai | Perilaku |
|---|---|---|
| `mode=` | `M`, `L`, `Q`, `H` | Level koreksi error; default `M` bila kosong/invalid |
| `mask=` | `0..7` | Paksa mask; bila di luar rentang → evaluasi 8 mask, pilih skor penalty terendah |
| Kapasitas maksimum | L=2956, M=2334, Q=1666, H=1276 byte | Batas tabel `qr_params` (`Modules/QRCode.bas:1180-1184` ukuran file) |

Mode encoding otomatis: numerik → alfanumerik → byte (UTF-8 tanpa ECI).

### 12.4 Representasi matriks & rendering

- `qr_gen` mengembalikan **string ASCII**, tiap karakter `'a'`..`'p'` (kode 97–112) menyandikan pola blok **2×2 modul**; tiap baris diakhiri `vbNewLine`.
- `DrawQRCode` (`Modules/QRCode.bas:2506-2630`):
  - `m = 2.5` poin per modul, `dm = 5` poin per karakter matriks.
  - Background putih `BC<addr>#BK`; modul hitam `BC<addr>#BR<n>`; group `BC<addr>#GR`.
  - Posisi group mengikuti `Range.Left`/`Range.Top` sel tujuan; ukuran lama dipertahankan bila ada.
  - Bila grouping gagal, background dihapus.
- `RenderQRCode` (`Modules/QRCode.bas:2457-2504`):
  - Memaksa group `55 × 55` poin.
  - Label opsional: textbox di `Left + 35`, lebar `Len(textValue) * 6`, tinggi 30, Arial 9, tanpa garis.
  - Konstruksi nama group memakai `Left(cellLocation,1)` & `Right(...,Len-1)` → **asumsi kolom satu huruf**; aman untuk `A1`, `N6`, tapi tidak untuk `AJ4`.
- Picture A4 dibuat di `Modules/Printing.bas:231-236` dengan `Shapes(ShapeName).Copy` → `Pictures.Paste` → nama `A4_<n>`.

### 12.5 Bug `IsMissing` pada parameter bertipe

`RenderQRCode` memakai:

```vb
Optional s_param As String, Optional addLabel As Boolean
If IsMissing(s_param) Then s_param = "mode=Q"
If IsMissing(addLabel) Then addLabel = True
```

Di VBA, `IsMissing` hanya benar untuk parameter `Optional` bertipe `Variant`. Keduanya bertipe konkret, sehingga:

- `s_param` menjadi `""` → `qr_gen` memakai default **`M`**, bukan `Q`.
- `addLabel` menjadi `False` → **label tidak dibuat**.

Hal yang sama terjadi di `EncodeBarcode` (`Modules/QRCode.bas:46-48`) untuk `pgraficky`, `pparams`, `pzones` (default yang dimaksudkan: 1, 0, 2). Karena itu pemanggilan `RenderQRCode` di `Printing.bas:116,229` menghasilkan QR ECC `M` tanpa label teks.

---

## 13. Aturan Bisnis, Konstanta & Named Range

### 13.1 Konstanta / nilai hard-code

| Nilai | Lokasi | Arti |
|---|---|---|
| `\\192.168.1.2\mis\qr_logistic\East-QR-Dump.accdb` | `Variables.bas:3` | Source data Access |
| `diancahw`, `rianput1`, `personal` | `ThisWorkbook.cls:14-16` | Whitelist user editable |
| `msado15.dll`, `msador15.dll` | `ThisWorkbook.cls:23-24` | Referensi ADO |
| `"K"` | `Scan.cls:23`, `Main.bas:16` | Mode kurasan |
| `Range("B10")` | `Main.bas:16` | Hard-code mode kurasan (diduga sinonim `scan_mode`) |
| `"OUT PREPARE"` | `Scan.cls:32`, `Main.bas:41,45` | Locator persiapan kirim |
| `'OUT'`, `'RETURN'`, `'RE'`, `'THROW'` | `Main.bas:17,22`; `Printing.bas:123,207`; `Inv.cls:94` | Status transaksi |
| `Time = 1` | `Main.bas:188,214` | Sentinel baris terarsip |
| `EPSON TM-T88V Receipt` | `Printing.bas:85` | Printer thermal |
| `55` | `QRCode.bas:2480-2481` | Ukuran QR |
| `2.5` / `5` | `QRCode.bas:2527-2528` | Modul / blok QR |
| `12` | `Printing.bas:210-246` | Label per halaman A4 |
| `A11`, `B11`, `C11`, `D11` | `Inv.cls:89-92` | Awal data lot di sheet `raw` |
| `yymmdd`, `yymmddhhmmss` | `Main.bas:120,199-200`; `Printing.bas:114,202` | Format nama tabel & `Unique` |

### 13.2 Named range yang dipakai (terverifikasi dari `xl/workbook.xml`)

| Prefix | Named range | Definisi di workbook | Dipakai di | Fungsi |
|---|---|---|---|---|
| scan | `scan_log` | `SCAN!$A$4` | `Variables.bas:13`, `Scan.cls` | Sel input scanner |
| scan | `scan_desc` | `SCAN!$A$5` | `Scan.cls:43` | Deskripsi part hasil lookup `database` |
| scan | `scan_locator` | `SCAN!$C$5` | `Scan.cls` | Locator aktif |
| scan | `scan_mode` | `SCAN!$A$6` | `Scan.cls` | Mode aktif (`K` / kosong) |
| scan | `scan_records` | `SCAN!$D$8` | `Main.bas:7` | Jumlah baris pending (`=COUNTA(C:C)-4`) |
| scan | `scan_pending` | `OFFSET(SCAN!$C$8,scan_records+2,0)` | `Scan.cls:45-50` | Baris tulis pending berikutnya |
| scan | `scan_upload` | `OFFSET(SCAN!$C$8,2,0,1,1)` | `Main.bas:11-15` | Baris teratas pending yang akan disubmit |
| scan | `scan_delete` | `OFFSET(SCAN!$B$8,2,0,1,6)` | `Main.bas:34` | Baris pending (6 kolom) yang dihapus setelah commit |
| inv | `inv_total` | `INV!$A$3` | `Main.bas:77` | Total stok (`=SUM(E:E)`) |
| inv | `inv_mode` | `INV!$A$4` | `Inv.cls:17,31` | Mode cari (`P` / `L`) |
| inv | `inv_search` | `INV!$B$5` | `Inv.cls:18,33` | Kata kunci pencarian |
| inv | `inv_formulas` | `INV!$B$7:$E$7` | `Main.bas:68` | Template rumus hasil INV |
| inv | `inv_header` / `inv_clear` | `inv_clear = OFFSET(INV!$B$9,1,0,1000000,4)` | `Main.bas:66` | Area bersih hasil INV |
| inv | `inv_results` | `OFFSET(INV!$B$9,1,0,raw!$B$8,4)` | `Main.bas:70` | Area hasil INV dinamis |
| log | `log_from` | `LOG!$B$5` | `Main.bas:107` | Tanggal awal filter log |
| log | `log_to` | `LOG!$F$5` | `Main.bas:108` | Tanggal akhir filter log (`=TODAY()`) |
| log | `log_formulas` | `LOG!$B$7:$H$7` | `Main.bas:132` | Template rumus hasil LOG |
| log | `log_header` | `LOG!$B$9:$H$9` | `Main.bas:138` | Header tabel LOG (`_FilterDatabase`) |
| log | `log_clear` | `OFFSET(LOG!$B$9,1,0,1000000,7)` | `Main.bas:129` | Area bersih hasil LOG |
| log | `log_results` | `OFFSET(LOG!$B$9,1,0,raw!$G$8,7)` | `Main.bas:134` | Area hasil LOG dinamis |
| print | `print_count` | `PRINT!$A$3` | `Printing.bas` | Total label dicetak (`=SUMIFS(print_copy_area,D10:D34,"><")`) |
| print | `print_post` | `PRINT!$A$4` | `Printing.bas` | Index/posisi baris atau halaman cetak |
| print | `print_month` | `PRINT!$B$5` | `paperA4` | Timestamp cetak (`=NOW()+9/24`) |
| print | `print_mode` | `PRINT!$C$5` | `Printing.bas` | Toggle `normal` / `recreate` |
| print | `print_custom` | `PRINT!$C$6` | `Printing.bas` | Toggle `off` / `on` |
| print | `print_copy_area` | `PRINT!$B$10:$B$34` | `Printing.bas` | Kolom jumlah copy per part |
| print | `print_custom_area` | `PRINT!$K$10:$K$34` | `Printing.bas` | Kolom qty kustom |
| paper | `paper_part` | `paper!$C$4` | `Printing.bas:106` | Part pada label thermal |
| paper | `paper_qty` | `paper!$L$11` | `Printing.bas:112` | Qty pada label thermal |
| paper | `paper_unique` | `paper!$U$4` | `Printing.bas:117` | Unique pada label thermal |
| paper | `paper_serial` | `paper!#REF!` | — | Referensi rusak (*broken ref*), tidak dipakai VBA |
| raw | `raw_mintime` | `raw!$B$2` | `Main.bas:184` | Hasil `MIN(Time)` untuk arsip |
| raw | `raw_inv_records` | `raw!$B$8` | `Main.bas`, `Inv.cls` | Jumlah baris `raw_inv` (`=COUNTA(A:A)-3`) |
| raw | `raw_inv` | `raw!$A$11` | `Main.bas:55,93` | Awal staging SQL INV / THROW |
| raw | `raw_log` | `OFFSET(raw!$F$10,1+raw!$G$8,0)` | `Main.bas:126` | Awal staging SQL LOG (`raw!$G$8 = COUNTA(F:F)-2`) |
| raw | `raw_print` | `raw!$K$11` | `Printing.bas:170,199` | Audit daftar Part & Qty cetak A4 |
| raw | `raw_clear` | `raw!$A$11:$L$100000` | `Main.bas`, `Printing.bas` | Area bersih sheet `raw` |
| database | `database` / `Query_from_MS_Access_Database` | `DATABASE!$B$5:$K$6114` | `ThisWorkbook.cls:21`, rumus | Tabel master `Barcode` dari `BOM.accdb` |

### 13.3 Konvensi penamaan shape

| Pola | Contoh | Pembuat |
|---|---|---|
| `BC$<col>$<row>#GR` | `BC$N$6#GR` | `DrawQRCode` (`QRCode.bas:2524,2624-2627`) |
| `BC$<col>$<row>#BK` | `BC$A$1#BK` | `DrawQRCode` (`QRCode.bas:2554,2562`) |
| `BC$<col>$<row>#BR<n>` | `BC$N$6#BR1` | `DrawQRCode` (`QRCode.bas:2622`) |
| `<GR>_Label` | `BC$N$6#GR_Label` | `RenderQRCode` (`QRCode.bas:2494`) |
| `A4_<n>` | `A4_1` | `Print_A4` (`Printing.bas:236`) |
| `shape_mode`, `shape_custom`, `shape_part`, `shape_locator`, `shape_border`, `shape_throw`, `shape_total` | — | Template sheet (diakses dari kode) |

### 13.4 Rumus kunci per sheet

Ringkasan rumus penting dari XML sheet (`xl/worksheets/sheet*.xml`) yang menghubungkan staging `raw` dan master `database` (`BOM.accdb`) ke UI:

| Sheet | Sel | Rumus | Peran |
|---|---|---|---|
| `SCAN` | `A5` (`scan_desc`) | `=IFERROR(INDEX(database[Description],MATCH(LEFT(scan_log,FIND(".",scan_log)-1),database[Part],0)),"na")` | Lookup deskripsi part dari `BOM.accdb` |
| `INV` | `B7:E7` (`inv_formulas`) | `B7=raw!A8`, `C7=raw!B8`, `D7=INDEX(database[Description],MATCH(C7,database[Part],0))`, `E7=raw!C8` | Gabung `Locator/Part/Qty` (`East-QR-Dump`) + `Description` (`BOM.accdb`) |
| `LOG` | `B7:H7` (`log_formulas`) | `B7=raw!F8`, `C7=raw!G8`, `D7=INDEX(database[Description],MATCH(C7,database[Part],0))`, `E7:H7=raw!H8:K8` | Gabung log (`East-QR-Dump`) + `Description` (`BOM.accdb`) |
| `PRINT` | `D10:I10` (dst.) | `D=Description`, `E=(Countpoint=1)`, `F=(Include=1)`, `G=From`, `H=To`, `I=IF(K>0,"",Qty)` via `INDEX(database[...],MATCH(C10,database[Part],0))` | Auto-fill atribut part dari `BOM.accdb` |
| `paper` | `C5,C6,E10,B11,L11` | Lookup `Description`, `Color`, `Packing` (`VLOOKUP` kol 7), `From & " to " & To` dari `database`; `L11` pilih `K` (custom) atau `I` (default) | Data label thermal |
| `paperA4` | `C2,E4,C5,C8,B9,L9` (×12 slot) | `OFFSET(raw_print,...)` untuk Part/Qty + `INDEX`/`VLOOKUP` ke `database` untuk deskripsi, warna, packing, `From to To` | Data 12 label per halaman A4 |

### 13.5 Mapping tombol (Shape → Macro)

Terverifikasi dari `xl/drawings/drawing1.xml`–`drawing4.xml`:

| Sheet | Shape | Makro yang dipanggil |
|---|---|---|
| Semua (`SCAN`, `INV`, `LOG`, `PRINT`) | `Rectangle: Rounded Corners 1..4` | `Click_Scan`, `Click_Inv`, `Click_Log`, `Click_Print` |
| `SCAN` | `shape_mode` | `submit` |
| `INV` | `shape_part`, `Rectangle 11` | `Inv.Search_Part` |
| `INV` | `shape_locator`, `Rectangle 12` | `Inv.Search_Loc` |
| `INV` | `shape_throw` | `Inv.Throw_INV` |
| `LOG` | `Rectangle: Rounded Corners 10` | `Get_LOG` |
| `PRINT` | `shape_mode` | `Printing.Print_Mode` |
| `PRINT` | `shape_custom` | `Print_CustomQty` |
| `PRINT` | `shape_thermal` | `Print_Thermal` |
| `PRINT` | `shape_a4` | `Print_A4` |

---

## 14. Temuan Teknis, Bug & Code Smell

> Bagian ini penting untuk migrasi: **jangan membawa perilaku ini ke web app tanpa keputusan sadar.**

| # | Temuan | Bukti | Dampak | Prioritas |
|---:|---|---|---|---|
| 1 | SQL dibangun dengan konkatenasi string tanpa escaping/parameter | `Main.bas:17,28,45,58-60,204-214`; `Inv.cls:94`; `Printing.bas:123,207` | Apostrophe di `Part`/`Unique` merusak query; risiko injeksi | Tinggi |
| 2 | `Run_SQLMulti` menonaktifkan error handler | `Query.bas:40` (`' On Error GoTo failconn`) | Error meledak; `ConnStatus=False` tidak pernah tercapai di fungsi ini | Tinggi |
| 3 | `Run_SQLMulti` membuka `.Open` berulang pada recordset yang masih terbuka | `Query.bas:53-61` | Potensi ADO error 3705 | Tinggi |
| 4 | `Archive_Data` mengirim `SQL5` ke argumen ke-4 (`SQL4`) | `Main.bas:217` → `Query.bas:38` | Masih dieksekusi sebagai statement ke-4, tapi penamaan menyesatkan | Sedang |
| 5 | `Get_Output` memakai `WHERE AND Time>...` (sintaks cacat) dan `'Log_...'` berkutip | `Main.bas:162,164` | Query kemungkinan gagal | Tinggi |
| 6 | `Get_LOG` menimpa `raw_log` tiap iterasi minggu | `Main.bas:115-128` (`CopyFromRecordset` selalu dari sel kiri-atas) | Hanya hasil iterasi terakhir yang tersisa | Sedang |
| 7 | Filter `Time` di `Get_LOG` tidak dibatasi per minggu `i` | `Main.bas:121,123` | Potensi duplikat lintas minggu | Sedang |
| 8 | `Get_INV_Unique` menerima parameter tapi mengabaikannya | `Main.bas:82-97` | THROW selalu memuat seluruh `Inventory_Throw` | Sedang |
| 9 | `submit()` memakai `Range("B10")` hard-code, bukan `scan_mode` | `Main.bas:16` vs `Scan.cls:23` | Mode bisa tidak sinkron bila layout berubah | Sedang |
| 10 | `Rec` dibaca sekali sebelum loop `Delete Shift:=xlUp` | `Main.bas:7-34` | Jika `scan_records` dinamis, loop bisa melompati baris | Sedang |
| 11 | Dual-write `Out_Prepare` + `Trx_Current` tanpa transaksi/rollback | `Main.bas:25-30` | Gagal INSERT kedua menyisakan baris `Out_Prepare` | Tinggi |
| 12 | Tidak ada pengecekan `ConnStatus` di `Get_INV`, `Throw_INV`, `Get_LOG`, `Get_Output`, cetak | `Main.bas:62,93,126,167`; `Inv.cls:95`; `Printing.bas:123,207` | User tidak tahu query/INSERT gagal | Sedang |
| 13 | `On Error Resume Next` menyembunyikan kegagalan | `ThisWorkbook.cls:12`; `Main.bas:64,130,169`; `Printing.bas:111,182,251` | Sulit debug | Sedang |
| 14 | `Print_Thermal` handler `cannotfind` tidak merestore printer/`ScreenUpdating`/visibilitas/proteksi | `Printing.bas:82-87,153-155` | Workbook bisa dalam keadaan buruk setelah error | Sedang |
| 15 | `DeleteShapes_Origin` menghapus semua shape tanpa `A4_` | `Printing.bas:286-291` | Shape statis template ikut terhapus | Sedang |
| 16 | Nama Picture `A4_<a Mod 12>` dipakai ulang tiap halaman | `Printing.bas:236` | Potensi bentrok nama shape | Rendah |
| 17 | `Unique` berbasis `computername` + `Now` + `Timer` | `Printing.bas:114,202` | Tidak guaranteed unik secara global; bentrok bila dua PC nama sama & waktu sama | Tinggi (untuk web) |
| 18 | `IsMissing` pada parameter `Optional` bertipe | `QRCode.bas:46-49,2463-2468` | Default `mode=Q`, `addLabel=True`, `graficky=1`, `zones=2` tidak aktif | Sedang |
| 19 | `RenderQRCode` mengasumsikan kolom satu huruf | `QRCode.bas:2474-2475` | Salah nama shape untuk `AJ4` dll. | Rendah |
| 20 | `DatePicker.DateSel` tidak dideklarasikan & tidak ada caller | `Forms/DatePicker.frm:296,310`; grep seluruh proyek | Hasil pilihan tanggal hilang | Sedang |
| 21 | Whitelist username adalah satu-satunya kontrol akses | `ThisWorkbook.cls:14-18` | Tidak ada audit trail per user di DB | Sedang |
| 22 | Navigasi bergantung pada trik `raw.Visible = True` | `Variables.bas:8-14` dll. | Error di tengah bisa membuat semua sheet tersembunyi | Rendah |

---

## 15. Kode Mati / Eksperimen / Scratch

| Item | Lokasi | Alasan |
|---|---|---|
| `Module1.Macro1` | `Modules/Module1.bas:2-31` | Macro recorder; menulis `"sgsd"`; tidak ada caller; tidak ada `Protect` di akhir |
| `Module1.asgdhas` | `Modules/Module1.bas:33-36` | Menulis `"ghj"` lalu `"hello"`; nama acak |
| `Printing.Macro5` | `Modules/Printing.bas:327-330` | Hanya `StatusBar = False`; atribut recorder |
| `QRCode.ahsgdasd` | `Modules/QRCode.bas:24-27` | Hard-coded tiket contoh |
| `QRCode.Test_RenderQRCode` | `Modules/QRCode.bas:2452-2454` | Smoke test `"Hello World"` |
| `QRCode.Create_GIROCODE_QR` | `Modules/QRCode.bas:2632-2650` | Demo payload EPC dengan placeholder `(BIC)`, `(IBAN)`, dll. |
| `Forms/DatePicker.frm` | seluruh file | Tidak ada pemanggil; `DateSel` tidak dibaca |
| Blok INSERT lama | `Microsoft Excel Objects/Scan.cls:60-73` | Dipindah ke `Main.submit` |
| `SQL4` alternatif arsip | `Modules/Main.bas:210-212` | Dikomentari |
| `LogPath` lama | `Modules/Query.bas:48` | Path West yang tidak aktif |
| Slot A4 alternatif | `Modules/Printing.bas:222-225` | `Case 12..15` dikomentari |
| Highlight `imgOval` | `Forms/DatePicker.frm:338-341` | Dikomentari; `imgOval.Visible=False` permanen |
| `Label2_Click` | `Forms/DatePicker.frm:48-50` | Event kosong |
| `bc_2D`/`bc_1D` (Calc) | `Modules/QRCode.bas:1976-2218` | Tidak dipanggil dari caller aktif .xlsm; jalur fallback untuk LibreOffice |
| `EncodeBarcode` | `Modules/QRCode.bas:39-89` | Tidak ada caller aktif; hanya contoh pemakaian di komentar baris 33-34 |

---

## 16. Bab Migrasi: Excel → Web App + Supabase

### 16.1 Ruang lingkup web app saat ini

Berdasarkan informasi Anda: web app **sudah terhubung ke Supabase**, namun **baru mencakup scan dan transaksi**. Dokumen ini sengaja dibuat sedetail mungkin supaya bisa dipakai sebagai:

1. **Daftar cek paritas** — fitur Excel mana yang sudah/mbelum ada di web.
2. **Spesifikasi perilaku** — aturan yang harus sama persis (parser tiket, status locator, dual-write).
3. **Daftar utang teknis** — bug Excel yang **tidak boleh** dibawa ke implementasi web.
4. **Peta ekspansi** — fitur berikutnya setelah scan + transaksi (inventory/THROW, log, arsip, cetak).

> Status di tabel di bawah memakai label **`Sudah ada (klaim)`** hanya untuk scan & transaksi sesuai informasi Anda. Untuk fitur lainnya, ditandai **`Belum dikonfirmasi`** — perlu dicek ke kode web app sebelum dicentang.

### 16.2 Matriks paritas fitur

| ID | Fitur Excel | Status web (perlu diverifikasi) | Prioritas migrasi | Catatan / syarat paritas |
|---|---|---|---|---|
| F-01 | Whitelist user + read-only otomatis | Belum dikonfirmasi | Tinggi | Web sebaiknya pakai auth Supabase + RLS, bukan `Environ("username")` |
| F-02 | Navigasi antar panel | Sudah ada (klaim: scan) | Sedang | Tidak perlu meniru trik `raw.Visible` |
| F-03 | Scan parser `#locator`, `KURASAN-IN`, `N-OUT`, `OUT PREPARE`, `xx-yy-zz`, tiket `Part.qty.Unique`, `NA→OUT` | Sudah ada (klaim: scan) | **Kritis** | Parser harus menerima `Unique` mengandung titik; jangan pakai `Split(".")` naive |
| F-04 | Submit → `INSERT Trx_Current` + hapus pending | Sudah ada (klaim: transaksi) | **Kritis** | `Tm` harus konsisten untuk dua tabel; hapus pending hanya setelah commit |
| F-04a | OUT PREPARE → dual-write `Out_Prepare` + `Trx_Current('OUT')` | Belum dikonfirmasi | **Kritis** | Harus dalam **satu transaksi** (perbaikan dari Excel) |
| F-04b | KURASAN-IN → `UPDATE` transaksi `OUT` jadi `RETURN` by `Unique` | Belum dikonfirmasi | **Kritis** | Perlu aturan jika tidak ada `OUT` yang cocok |
| F-05 | Cari stok Part/Locator + agregat | Belum dikonfirmasi | Sedang | `LIKE '%…%'` + `GROUP BY` |
| F-06 | THROW dengan pecah lot sampai `cumqty = totalqty` | Belum dikonfirmasi | Sedang | Perlu konfirmasi UI + transaksi atomik |
| F-07 | Log & Output dengan filter tanggal Sabtu | Belum dikonfirmasi | Rendah | DatePicker Excel rusak → desain ulang date range picker |
| F-08 | Arsip mingguan `Output_/Log_YYMMDD`, `Time=1` | Belum dikonfirmasi | Sedang | Di web lebih baik tabel `archived_at` / partisi daripada `Time=1` |
| F-09 | Cetak thermal + QR `paper!N6` | Tidak relevan (web) | Rendah | Perlu presentation layer: PDF/ESC-POS/browser print |
| F-10 | Cetak A4 12-up | Tidak relevan (web) | Rendah | CSS print grid lebih cocok daripada `Picture.Paste` |
| F-11 | Mesin QR | Tidak relevan jika QR digenerate client-side | Sedang | Gunakan library QR standar; **format payload tetap `Part.qty.Unique`** agar scanner lama tetap terbaca |
| F-12 | DatePicker | Belum dikonfirmasi | Sedang | Jangan tiru bug `DateSel` |
| F-13 | Ekspor VBA | Tidak relevan | — | Web tidak perlu |
| — | Audit trail user & waktu per transaksi | Tidak ada di Excel | Tinggi | Manfaatkan `auth.uid()` + `created_at` di Supabase |

### 16.3 Pemetaan data Access → Supabase (usulan)

| Access object | Supabase/Postgres (usulan) | Kolom kunci | Catatan |
|---|---|---|---|
| `Barcode` (`BOM.accdb`) | `public.parts_master` (atau `bom_barcode`) | `part text primary key`, `description text`, `color text`, `qty numeric`, `from_loc text`, `to_loc text`, `packing text`, `workcentre text`, `countpoint boolean`, `include boolean` | Master part & rute (`From`/`To`, `Workcentre`, `Countpoint`) untuk lookup `SCAN`, `INV`, `LOG`, dan `PRINT` |
| `Trx_Current` | `public.trx_current` | `id uuid default gen_random_uuid()`, `part text`, `qty numeric`, `unique_code text`, `locator text`, `occurred_at timestamptz`, `created_by uuid`, `created_at timestamptz` | `unique_code` menggantikan `Unique` (kata cadangan); indeks pada `unique_code`, `locator`, `occurred_at` |
| `Out_Prepare` | `public.out_prepare` | `id`, `part`, `qty`, `unique_code`, `locator text default 'OUT PREPARE'`, `occurred_at`, `trx_id uuid references trx_current(id)` | Hubungkan ke transaksi agar dual-write tidak bisa setengah jadi |
| `Inventory` (view/agregat) | view `public.inventory` atau tabel `inventory_lot` + view agregat | `locator`, `part`, `sum(qty)` | Bisa dihitung dari `trx_current` bila cocok |
| `Inventory_Throw` | `public.inventory_throw` | `locator`, `part`, `qty`, `unique_code` | Sumber lot untuk THROW |
| `Log`, `Lognew` | `public.log_entry` + view `log_new` | `occurred_at`, payload | Hindari tabel per minggu |
| `Log_YYMMDD`, `Output_YYMMDD` | `public.log_archive`, `public.output_archive` dengan `week_ending date`, atau partisi | `week_ending` | Menggantikan naming dynamic `Log_`/`Output_` |
| `Output1` | `public.output_current` | `occurred_at` | — |
| `OUT`, `MINX` (query) | view SQL / fungsi | — | Terjemahkan subquery `DELETE` menjadi view |
| `Time = 1` sentinel | `archived_at timestamptz null` | — | Jangan pakai angka `1` sebagai penanda |
| — | `public.scan_pending` | `id`, `locator`, `part`, `desc`, `qty`, `unique_code`, `mode`, `created_by`, `created_at` | Staging scan; di Excel ini named range `scan_pending` |

Contoh constraint yang disarankan:

```sql
-- Usulan, bukan kode yang dijalankan saat dokumentasi dibuat
alter table public.trx_current
  add constraint trx_current_locator_check
  check (locator in ('OUT','OUT PREPARE','RETURN','RE','THROW','IN','A-01-02'));

create unique index if not exists trx_current_unique_locator_idx
  on public.trx_current (unique_code, locator);
```

> Constraint terakhir perlu dipertimbangkan matang: di Excel satu `Unique` bisa muncul di beberapa status (`OUT` lalu `RETURN`, atau `OUT` lalu `THROW`). Jika ingin menyimpan **riwayat** status, jangan pakai unique index pada `(unique_code, locator)`; pakai tabel event terpisah.

### 16.4 Perilaku yang WAJIB dipertahankan (acceptance criteria)

Berikut daftar yang bisa dipakai sebagai test case paritas:

| No | Skenario | Input | Expected (sesuai Excel) |
|---:|---|---|---|
| 1 | Scan locator | `#A-01-02` | `scan_locator = A-01-02` |
| 2 | Normalisasi `OUT.` | `#OUT.` | `scan_locator = OUT` |
| 3 | Mode kurasan | `KURASAN-IN` | `scan_mode = K` |
| 4 | Kembali ke OUT | `N-OUT` | locator `OUT`, mode kosong |
| 5 | OUT PREPARE | `OUT-PREPARE`, `out prepare`, `OUT_PREPARE` | locator `OUT PREPARE`, mode kosong |
| 6 | Locator polos | `A-01-02` | locator `A-01-02` |
| 7 | Tiket | `BCP36-9991.100.180417.0001` | Part=`BCP36-9991`, qty=`100`, Unique=`180417.0001` |
| 8 | Tiket tanpa locator | tiket saat locator kosong | tidak diproses (`Scan.cls:37` mensyaratkan locator ada) |
| 9 | Locator `NA` | tiket dengan locator `NA` | locator diubah jadi `OUT` |
| 10 | Submit normal | pending locator `A-01-02` | `INSERT Trx_Current(...,'A-01-02',Tm)`, pending terhapus |
| 11 | Submit OUT PREPARE | pending locator `OUT PREPARE` | `INSERT Out_Prepare(...,'OUT PREPARE',Tm)` **dan** `INSERT Trx_Current(...,'OUT',Tm)` dengan `Tm` sama |
| 12 | Submit kurasan | `scan_mode=K` | `UPDATE trx_current SET locator='RETURN' WHERE locator='OUT' AND unique_code=…` |
| 13 | Submit gagal koneksi | DB tidak tersedia | baris pending **tidak** terhapus (Excel: `ConnStatus=False`) |
| 14 | `Unique` unik | cetak dua label cepat | tidak boleh sama (Excel rentan bentrok — web harus memperbaiki) |
| 15 | Format QR | QR hasil cetak | payload tetap `Part.qty.Unique` agar parser lama kompatibel |
| 16 | THROW | pilih 2 baris dengan total 150 | lot di-INSERT sampai `cumqty = 150`, tidak lebih |
| 17 | Arsip | `MIN(Time) <= LastWE` | snapshot `Output_/Log_`, hapus `Unique` yang sudah OUT, tandai sisa `Time=1` |

### 16.5 Hal yang sebaiknya DITINGGALKAN / diperbaiki di web

| Perilaku Excel | Alasan | Pengganti di web |
|---|---|---|
| Whitelist `Environ("username")` | Tidak aman & tidak auditabel | Supabase Auth + RLS + `created_by` |
| SQL konkatenasi | Injeksi & rusak karena apostrophe | Prepared statement / PostgREST parameter |
| `Time` sebagai serial number Excel + sentinel `1` | Sulit dibaca & ambiguous | `timestamptz` + `archived_at` |
| Nama tabel dinamis `Log_YYMMDD` | Migrasi & query rumit | Satu tabel + kolom `week_ending` / partisi |
| `Unique` dari `computername + Now + Timer` | Tidak global-unik | `uuid` / ULID, tapi tetap simpan `unique_code` kompatibel format lama |
| `ConnStatus` global | State bersama, race condition | Tangani error per request, tampilkan ke user |
| Pending disimpan di named range sheet | Tidak persisten & rawan hilang | Tabel `scan_pending` di Supabase dengan status `pending/committed/failed` |
| Dual-write tanpa transaksi | Data setengah jadi | Database transaction / RPC Postgres |
| DatePicker `DateSel` lokal | Hasil hilang | State form yang eksplisit |
| QR sebagai Excel `Shape` | Tidak portabel | Library QR (client SVG/canvas) + format payload yang sama |

### 16.6 Urutan migrasi yang disarankan

```mermaid
flowchart LR
    A["1. Pastikan scan parser & format QR"] --> B["2. Scan pending table di Supabase"]
    B --> C["3. Submit transaksional + dual-write OUT PREPARE"]
    C --> D["4. RETURN (kurasan) & status locator"]
    D --> E["5. Inventaris & THROW"]
    E --> F["6. Log / filter tanggal"]
    F --> G["7. Arsip mingguan"]
    G --> H["8. Cetak/PDF + QR presentation"]
```

### 16.7 Checklist verifikasi paritas

- [x] 21 komponen Excel sudah dipetakan ke fitur web (atau dinyatakan tidak relevan). Lihat `PROJECT.md` bagian 13.
- [ ] 17 skenario di [16.4](#164-perilaku-yang-wajib-dipertahankan-acceptance-criteria) lulus. 74 test lulus; skenario 8-11 sudah tercakup oleh `src/__tests__/scanFlow.test.ts` dan alur `submit_scan`, tetapi skenario 14 dan kompatibilitas decoder Excel lama masih belum terverifikasi.
- [x] Parser menerima `Unique` dengan titik.
- [x] `OUT PREPARE` menghasilkan dua baris dengan timestamp identik. SQL memakai satu `v_occurred`; UI `DashboardPage` kini memanggil `createPendingScan`/`submitPendingScan` dan `scanFlow.test.ts` menguji routing locator `OUT PREPARE`.
- [x] `KURASAN-IN` hanya mengubah baris `OUT` dengan `Unique` yang sama.
- [x] Pending tidak terhapus bila commit gagal.
- [x] Tidak ada SQL konkatenasi.
- [x] Tidak ada sentinel `Time = 1`.
- [ ] QR web masih bisa discan oleh workflow Excel lama (kompatibilitas payload). Payload `Part.qty.Unique` sudah di-test, tetapi decoder Excel/VBA tidak tersedia di repo.
- [x] Ada audit `created_by` + `created_at`.

---

## 17. Lampiran

### 17.1 Indeks referensi cepat

| Topik | File:baris |
|---|---|
| Whitelist & refresh database | `Microsoft Excel Objects/ThisWorkbook.cls:11-25` |
| Navigasi sheet | `Modules/Variables.bas:5-56` |
| Koneksi Access | `Modules/Variables.bas:3`; `Modules/Query.bas:13,49` |
| `Run_SQL` | `Modules/Query.bas:2-36` |
| `Run_SQLMulti` | `Modules/Query.bas:38-76` |
| Parser scan | `Microsoft Excel Objects/Scan.cls:17-59` |
| Pending scan | `Microsoft Excel Objects/Scan.cls:45-50` |
| Submit | `Modules/Main.bas:2-38` |
| OUT PREPARE | `Modules/Main.bas:40-47`; `Microsoft Excel Objects/Scan.cls:30-33` |
| KURASAN / RETURN | `Microsoft Excel Objects/Scan.cls:22-23`; `Modules/Main.bas:16-18` |
| Cari stok | `Modules/Main.bas:49-79`; `Microsoft Excel Objects/Inv.cls:10-37` |
| THROW | `Microsoft Excel Objects/Inv.cls:69-113`; `Modules/Main.bas:82-97` |
| Log | `Modules/Main.bas:99-144` |
| Output / DSA | `Modules/Main.bas:146-180` |
| Arsip | `Modules/Main.bas:182-220` |
| Toggle cetak | `Modules/Printing.bas:3-67` |
| Cetak thermal | `Modules/Printing.bas:69-155` |
| Cetak A4 | `Modules/Printing.bas:157-277` |
| Format `Unique` | `Modules/Printing.bas:114,202` |
| Cari printer | `Modules/Printing.bas:299-324` |
| QR provenansi | `Modules/QRCode.bas:3-12` |
| `EncodeBarcode` | `Modules/QRCode.bas:39-89` |
| `qr_gen` / opsi | `Modules/QRCode.bas:1494-1974` (file) |
| `RenderQRCode` | `Modules/QRCode.bas:2457-2504` |
| `DrawQRCode` | `Modules/QRCode.bas:2506-2630` |
| GIROCODE | `Modules/QRCode.bas:2632-2650` |
| Export VBA | `Modules/Module2.bas:15-128` |
| DatePicker | `Forms/DatePicker.frm:19-348` |
| Daftar komponen | `_INDEX.txt:4-20` |
| Daftar prosedur | `_PROCEDURES.txt:4-161` |

### 17.2 Ringkasan satu halaman (cheat sheet)

```
WORKBOOK  : QRCode rev2.2 Printec Racking System 2025 FIX Last.xlsm
DB TRX    : \\192.168.1.2\mis\qr_logistic\East-QR-Dump.accdb (ACE OLEDB 12)
DB MASTER : \\192.168.1.2\mis\QR_LOGISTIC\BOM.accdb (tabel Barcode → sheet DATABASE)
USER EDIT : diancahw | rianput1 | personal (sisanya read-only)

SHEET     : SCAN → INV → LOG → PRINT (+ DATABASE, raw, paper, paperA4, template)

TIKET     : Part.qty.Unique          contoh BCP36-9991.100.180417.0001
UNIQUE    : 6 char PC + 14 digit (yymmddhhmmss + fraksi Timer)*100

SCAN      : #locator | KURASAN-IN | N-OUT | OUT PREPARE | xx-yy-zz | tiket
SUBMIT    : RETURN (kurasan) → Out_Prepare (OUT PREPARE) → Trx_Current
STATUS    : OUT | OUT PREPARE→OUT | RETURN | RE | THROW | Time=1 (arsip)
STOK      : Inventory (SUM qty) → THROW → Inventory_Throw per lot
ARSIP     : Output_YYMMDD + Log_YYMMDD + DELETE + Time=1
CETAK     : thermal EPSON TM-T88V (1/halaman, paper!N6) | A4 (12/halaman)
QR        : MIT Madeta 2013; QR/DM/128/39/EAN/I2of5; shape 55x55; ECC M (bug IsMissing)
DEAD CODE : Macro1, Macro5, asgdhas, ahsgdasd, Test_RenderQRCode, GIROCODE, DatePicker
```

### 17.3 Glosarium

| Istilah | Definisi singkat |
|---|---|
| `ADODB` | Objek COM untuk akses database (Connection, Recordset) |
| `ACE OLEDB 12.0` | Provider Microsoft Access 2007+ (`.accdb`) |
| `CopyFromRecordset` | Menuangkan hasil query ke Excel Range mulai sel kiri-atas |
| `WE` | Week Ending, Sabtu |
| `Named range` | Nama workbook untuk satu sel/range; tidak ikut terekspor |
| `CodeName` | Nama internal VBA sheet (mis. `Imprint` → tab `PRINT`) |
| `Shape` | Objek gambar/vector Excel; dipakai sebagai tombol & modul QR |
| `Unique` | ID label; di web disarankan `unique_code` |
| `RE` | Recreate, cetak ulang label |
| `THROW` | Scrap/buang stok |
| `Out_Prepare` | Tabel jejak locator asli `OUT PREPARE` |
| `Supabase` | Backend Postgres + Auth + RLS + Realtime yang dipakai web app |

---

**Akhir dokumen.** Jika ada perubahan pada workbook asli (terutama definisi named range, QueryTable `database`, dan macro assignment pada shape), dokumen ini perlu diperbarui dengan meregenerasi ekspor via `Module2.ExportAllVBA()`.
