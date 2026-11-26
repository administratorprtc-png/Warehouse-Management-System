# Dokumentasi Teknis Monitoring

Dokumen ini menjelaskan secara rinci cara kerja dua halaman monitoring pada project ini:

| Halaman | File | Fungsi |
|---|---|---|
| **IN** | `NEW_Monitoring_Transaksi.html` + `private/NEW_Monitoring_Transaksi.js` | Membandingkan **ID Tag** (master) dengan **Scan Transaksi** |
| **OUT** | `Monitoring_Out.html` + `private/Monitoring_Out.js` | Membandingkan **Tally Sheet** (master) dengan **Scan OUT / Transaksi** |

Keduanya adalah aplikasi browser vanilla JavaScript (tanpa framework/bundler) yang memakai **SheetJS 0.18.5** (dari CDN) untuk membaca dan menulis file Excel/CSV. Seluruh logika ada di satu file JS per halaman, di scope global kecuali blok IIFE "Input Otomatis" di bagian bawah masing-masing file.

---

## Daftar Isi

1. [Arsitektur umum](#1-arsitektur-umum)
2. [Konsep yang dipakai bersama](#2-konsep-yang-dipakai-bersama)
3. [Halaman IN: Cek ID Tag vs Scan Transaksi](#3-halaman-in-cek-id-tag-vs-scan-transaksi)
4. [Halaman OUT: Cek Tally Sheet vs Scan OUT](#4-halaman-out-cek-tally-sheet-vs-scan-out)
5. [Perbedaan IN vs OUT](#5-perbedaan-in-vs-out)
6. [Edge cases, heuristik, dan jebakan](#6-edge-cases-heuristik-dan-jebakan)
7. [Panduan operasional singkat](#7-panduan-operasional-singkat)
8. [Peta fungsi dan nomor baris](#8-peta-fungsi-dan-nomor-baris)

---

## 1. Arsitektur umum

### 1.1 Alur data level tinggi

```
 ┌──────────────────┐        ┌────────────────────┐
 │ File MASTER      │        │ File SCAN          │
 │ (ID Tag / Tally) │        │ (Trx / Scan OUT)   │
 └────────┬─────────┘        └─────────┬──────────┘
          │  upload / drag / auto-input│  upload / folder picker / auto-input
          ▼                            ▼
   XLSX.read(ArrayBuffer)       XLSX.read(ArrayBuffer)
          │                            │
   parseTag() / parseTally()     parseTrx()
   (ambil ITEM/Part + Qty)       (ambil Part, Qty, Unique, Locator, Time, Keterangan)
          │                            │
          │                    normalisasi + dedupe Unique
          ▼                            ▼
   ┌───────────────────────────────────────────┐
   │  ANALISIS / PERBANDINGAN (per shift)      │
   │  IN  -> analyze()      : queue ITEM+QTY   │
   │       -> pickSum()     : fallback Beda QR │
   │  OUT -> analyzeOut()   : dedupe + RELABEL │
   │       -> compareShift(): pool OUT per Part│
   └───────────────────┬───────────────────────┘
                       ▼
        res = { list, extra, skip/tabin, per-shift counters, ... }
                       │
       ┌───────────────┼────────────────┐
       ▼               ▼                ▼
  render()/rows()  renderChart()   download() (.xlsx)
  (tabel + tab +   (grafik batang) (6 sheet di IN, 4 sheet di OUT)
   filter ala Excel)
```

### 1.2 Sumber data dan penyimpanan path

Tidak ada `localStorage` / `sessionStorage`. Path folder yang pernah dipilih disimpan sebagai **`FileSystemDirectoryHandle`** di **IndexedDB**:

| Halaman | Database | Object store | Key |
|---|---|---|---|
| IN | `idtag_auto` (v1) | `h` | `rekap`, `monitoring` |
| OUT | `tally_auto` (v1) | `h` | `tally`, `monitoring` |

`showDirectoryPicker({ id: key, mode: "read" })` memberi petunjuk folder terakhir ke browser. Sebelum memakai handle tersimpan, aplikasi memanggil `queryPermission({mode:"read"})`, lalu `requestPermission()` jika belum granted. Kegagalan IndexedDB/permission diabaikan dan jatuh ke pemilih folder.

Fitur folder picker hanya ada di Chromium (Chrome/Edge) dan memerlukan secure context (localhost / HTTPS / file yang diizinkan). Jika `window.showDirectoryPicker` tidak ada, muncul pesan: *"Browser ini tidak mendukung akses folder. Buka file ini di Chrome atau Edge."*

Tombol `⟳` (`#resetPath`) hanya **melupakan handle** di IndexedDB (setelah `confirm`); tidak mengosongkan data yang sedang dimuat.

---

## 2. Konsep yang dipakai bersama

### 2.1 Normalisasi nilai

Kedua halaman memakai helper yang sama (`NEW_Monitoring_Transaksi.js:101-112`, `Monitoring_Out.js:117-153`):

| Helper | Aturan | Contoh |
|---|---|---|
| `normPart(v)` | `String(v ?? "").trim().toUpperCase()` | `" hlw03-ja11 "` → `"HLW03-JA11"` |
| `normPartTrx(v)` | `normPart(v)` lalu buang suffix `spasi + 4 digit` di akhir | `"HLW03-JA11 0112"` → `"HLW03-JA11"` |
| `toQty(v)` | number dipakai apa adanya; string dibuang `,` dan spasi lalu `Number()`; kosong/NaN → `null` | `"1,234"` → `1234`, `"1.234"` → `1.234` |
| `parseTime(v)` | serial Excel → epoch UTC; `Date` → `Date.UTC(...)`; string `YYYY-MM-DD HH:mm[:ss]` atau `DD/MM/YYYY HH:mm[:ss]`; gagal → `null` | `45000.5` → epoch UTC |
| `fmt(ms)` | `toISOString().slice(0,19)` → tampilan **UTC** `YYYY-MM-DD HH:mm:ss` | - |
| `esc(s)` | escape `& < > "` sebelum disisipkan ke `innerHTML` | - |
| `nf(n)` | `toLocaleString("id-ID")` | `1234` → `"1.234"` |

**Penting:** suffix 4 digit (nomor MD) hanya dibuang di sisi **scan**, bukan di sisi **master**. Jadi master `HLW03-JA11 0112` tidak akan cocok dengan scan `HLW03-JA11`. Tidak ada penghapusan karakter khusus, collapse spasi internal, atau normalisasi unicode. Unique bersifat **case-sensitive** (hanya di-`trim()`).

### 2.2 TAB_IN

File `Data.xlsx` / `Tab In.xlsx` berisi daftar part yang **tidak perlu dicocokkan** (sudah tercatat sebagai barang masuk TAB_IN).

- Sheet dicari dengan nama `TAB_IN` (case-insensitive); fallback ke satu-satunya sheet.
- Kolom **A** dibaca sebagai array; header `"Part"` dibuang (`IN:970-986`, `OUT:1233-1248`).
- Nilai dinormalisasi dengan `normPart` (tanpa membuang suffix 4 digit).
- Disimpan di `tabIn = { set: Set, n: jumlah unik, err: string }`.
- Jika TAB_IN belum di-upload/gagal, muncul peringatan: *"Item/Part TAB_IN masih ikut dicocokkan/dibandingkan."*

### 2.3 Shift

| Halaman | Shift yang dipakai | Catatan |
|---|---|---|
| IN | 1, 2, 3 | perbandingan dilakukan **terpisah per shift** |
| OUT | 1 dan 3 | Shift 2 dibuang; jika hanya ada file Shift 2, hasil disembunyikan |

Tebakan shift: regex `/shift\s*[-_ ]?([123])/i` pada nama file; jika tidak ada, fallback dari **median waktu UTC**: jam 07–15 → 1, 15–23 → 2, lain → 3 (`IN:190`, `OUT:214`).

### 2.4 Week Ending (WE) — `weSat`

Dipakai oleh auto-input. Minggu shift 1 → Sabtu **sebelumnya**; Minggu shift 2/3 → Sabtu **berikutnya** (`IN:1410`, `OUT:1879`).

---

## 3. Halaman IN: Cek ID Tag vs Scan Transaksi

File: `NEW_Monitoring_Transaksi.html`, `private/NEW_Monitoring_Transaksi.js` (1645 baris).

### 3.1 UI dan state

**UI (HTML):**
- `#dz1` / `#f1` → upload file **ID Tag** (`.xlsx,.xlsm,.xls`).
- `#dz2` / `#f2` → upload **Scan Transaksi**, boleh banyak file (`multiple`, `.xlsx,.xlsm,.xls,.csv`).
- `#dz3` / `#f3` → upload **TAB_IN** (`.xlsx,.xls,.csv`).
- `#sheet` → dropdown sheet master (hanya sheet bernama angka).
- `#btnAuto` → Input Otomatis; `#resetPath` → lupa path tersimpan.
- `#sel` (info sheet), `#out` (statistik + chart), `#res` (tabel hasil), `#filterPop` (popup filter kolom).
- `#fl` → daftar file scan dengan select shift dan tombol hapus; `#rtrx` → reset scan.

**State utama (`:12-26`):**

```js
const TAGCOLS = { 1: [0, 1, 2], 2: [6, 7, 8], 3: [11, 12, 13] }; // [ITEM, QTY, KET]
let tabIn = { set: new Set(), n: 0, err: "" };
let tagWB = null, files = [], fid = 0, res = null, tab = "all";
let filterItem = "", filterLoc = "", filterMd = "", activePopCol = null;
let q = "", sf = "all", uOpen = false, kOpen = false;
```

- `tagWB` = workbook master; `files[]` = `{id, name, rows, bad, minT, maxT, shift, fdate}`; `res` = hasil terakhir.
- `tab` ∈ `all, ok, miss, md, bqr, extra, tabin, move, throw, out` (UI hanya menampilkan 4 tombol: `all, ok, miss, md`).
- `sf` = filter shift untuk statistik/chart/tabel; `q` = teks search tabel; `uOpen`/`kOpen` = toggle kolom Unique/KET.

### 3.2 Cara memasukkan data

#### Manual / drag & drop (`:1232-1257`)

`bindDrop(zone, input, fn)` memasang `onchange` pada `<input type=file>` dan handler `dragenter/dragover/dragleave/drop` pada zone. `input.value = ""` setelah dipakai agar file yang sama bisa dipilih lagi. `window` level `dragover`/`drop` di-`preventDefault` agar browser tidak membuka file saat drop di luar zone.

- `#f1` → `loadTag(list)` (hanya `list[0]`).
- `#f2` → `loadTrx(list)` (semua file).
- `#f3` → `loadTabInUp(list)` (hanya `list[0]`).

Semua file dibaca via `file.arrayBuffer()` → `XLSX.read(buf, {type:"array"})`. Tidak ada validasi ekstensi/ukuran di JS (hanya atribut `accept` di HTML).

#### `loadTag(list)` — `:1118-1148`

1. Baca workbook.
2. `nums = wb.SheetNames.filter(isNumSheet)` dengan `isNumSheet = /^\s*\d+\s*$/`; error jika tidak ada.
3. `tagWB = wb`; isi `#sheet` dengan nama-nama sheet angka (urutan apa adanya dari workbook).
4. `autoSelect()`, `showErr("")`, `run()`.

Saat error: `tagWB = null`, `#sheet` di-disable, error ditampilkan, tetap `run()` agar output hilang.

#### `loadTrx(list)` — `:1149-1179`

Tiap file: `parseTrx()` → error jika `rows.length === 0`. Jika sudah ada file dengan nama sama, entry lama di-`splice` dan diganti. Entry baru:

```js
{ id: ++fid, name, rows, bad, minT, maxT,
  shift: guessShift(...), fdate: fileDate(...) }
```

Lalu di-sort by `shift`, lalu `name`; `renderFiles()`, `autoSelect()`, `runKeepErr(errs)`. `runKeepErr` (`:1180`) memanggil `run()` lalu mengembalikan pesan error parsing yang sempat dihapus oleh `run()` (`run()` selalu memanggil `showErr("")` di awal).

#### Input Otomatis — `:1373-1645` (IIFE)

Konstanta dan helper: `MON_EN`, `MON_ID`, `monAlt`, `monRe`, `dstr`, `st()` (**no-op**), `dbOpen()`, `dbDo()`, `sub()`, `fil()`, `ls()`, `collect()`, `weSat()`, `matchDate()`, `getRoot()`, `forget()`, `resetPath()`, `resolveDir()`, `findIdTag()`, `findTabIn()`, `findTrx()`, `autoInput()`.

Alur `autoInput()` (`:1560-1642`):

1. Cek dukungan `showDirectoryPicker`.
2. Tentukan shift dari jam: `07–15 → 1`, `15–23 → 2`, lain → `3`. Tanggal `sd` = hari ini, atau kemarin jika jam `<07`.
3. `sat = weSat(sd, sh)`.
4. `getRoot("rekap", "01 REKAP SJ 480 DATA ENTRY FG")` → `resolveDir(...)` (folder yang dipilih harus bernama demikian, kalau tidak handle dilupakan + error).
5. `getRoot("monitoring", "Monitoring (berisi Tab In.xlsx + folder Data)")` → `resolveDir(..., "Monitoring")`.
6. `Promise.all([findIdTag(rekap, sat, now), findTabIn(mon), findTrx(mon, sd)])`.
   - `findIdTag` (`:1476`): kandidat tahun = tahun `sat`/`now`, folder `ID TAG`, folder bulan, lalu file WE dengan skor `matchDate` tertinggi; tie-break `lastModified` terbaru. Traversal Excel maksimal depth 2, skip file `~$...`.
   - `findTrx` (`:1525`): nama **exact** `Trx_Current_DD-MM-YYYY_ShiftN.xlsx` atau versi tahun 2 digit, dicari di `Data/WE_ DD_MM_YYYY/`, `Data/`, lalu arsip `Data/<YYYY>/<MON_EN>/WE_ ...`. Ketiga shift dicari paralel.
7. `resetTrx()` → `loadTag([tagFile])` → `loadTabInUp([tabFile])` jika ada.
8. Jika scan untuk `sd` kosong, ambil tanggal dari **sheet angka di file ID Tag** (`DDMM` → tanggal, tahun disesuaikan), filter `< sd`, sort terbaru, coba maksimal **14 hari** ke belakang via `findTrx`.
9. Jika tetap kosong → error; jika ada → `loadTrx(trx.map(x => x.file))`.
10. `st(...)` dipanggil dengan ringkasan, tetapi karena `st` fungsi kosong, ringkasan tidak pernah terlihat. Yang tampil hanya error banner `#err` dan perubahan data.

### 3.3 Cara ambil item master (ID Tag)

#### Pemilihan sheet

`loadTag` hanya menerima sheet bernama angka (biasanya `DDMM`). `autoSelect()` (`:411-424`) memilih otomatis:

```js
const f = files[0], [d, m] = f.fdate;
const cand = pad(d) + pad(m);           // DDMM
const hit = [...$("sheet").options].map(o => o.value)
  .find(v => v.trim() === cand);
if (hit) { $("sheet").value = hit; autoMsg = "Otomatis dari tanggal file"; }
else autoMsg = 'Sheet "' + cand + '" tidak ada, pilih manual';
```

`files[0]` adalah file pertama **setelah sort by shift lalu nama**, bukan file terbaru. `fdate` diambil dari nama file scan (regex `D-M-Y`) atau fallback dari `minT` waktu scan (UTC). Mengganti sheet manual menghapus `autoMsg`.

#### Kolom tetap per shift — `TAGCOLS` (`:12`)

| Shift | ITEM (0-based) | QTY | Keterangan |
|---|---|---|---|
| 1 | 0 (A) | 1 (B) | 2 (C) |
| 2 | 6 (G) | 7 (H) | 8 (I) |
| 3 | 11 (L) | 12 (M) | 13 (N) |

**Tidak ada pencarian header dinamis.** Satu sheet diparsing 3 kali oleh `run()` (sekali per shift) dengan indeks berbeda. Baris dengan ITEM persis `"ITEM"` dilewati.

#### `parseTag(wb, name, sh, skip)` — `:206-240`

```js
const rg = XLSX.utils.decode_range(ws["!ref"]);
const [ci, cq, ck] = TAGCOLS[sh];
for (let r = rg.s.r; r <= rg.e.r; r++) {
  const it = val(r, ci);
  if (it == null) continue;
  const item = normPart(it);                       // trim + UPPERCASE
  if (!item || item === "ITEM") continue;
  const k = val(r, ck), ket = k == null ? "" : String(k).trim();
  if (isMC(ket)) { mc++; continue; }               // /^MC(?![A-Z0-9])/i
  const qty = toQty(val(r, cq));
  if (skip && skip.has(item)) {                    // skip = tabIn.set
    tabin.push({ row: r+1, item, qty, ket }); continue;
  }
  if (qty == null) noQty++;
  rows.push({ row: r+1, item, qty, ket });
}
```

Aturan penting:
- Sel error (`x.t === "e"`) atau kosong dianggap `null` → dilewati.
- Keterangan hanya di-`trim()`, case asli disimpan.
- Baris dengan keterangan diawali `MC` (kata utuh, case-insensitive) **disembunyikan** dan dihitung di `tag.mc`. `MC123` / `MCH...` tidak terkena.
- Item yang ada di TAB_IN dipindah ke `tag.tabin`, **tidak ikut** analisis.
- **Duplikat master tidak di-deduplikasi** — tiap baris menjadi satu requirement tersendiri.
- Baris tanpa QTY tetap masuk `rows` dengan `qty = null` dan dihitung di `noQty`; saat analisis selalu berstatus `miss`.

### 3.4 Cara ambil data Scan Transaksi

#### `parseTrx(wb)` — `:125-188`

**Pemilihan sheet & header:**

```js
const need = ["part","qty","unique","locator","time"];
for (const name of wb.SheetNames) {
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name],
    {header:1, raw:true, defval:null});
  const hdr = aoa[0].map(h => String(h == null ? "" : h).trim().toLowerCase());
  found = hdr;
  if (need.every(k => hdr.includes(k))) { pick = {aoa, hdr}; break; }
}
```

- Sheet pertama yang **baris pertamanya** memuat kelima header persis (setelah `trim().toLowerCase()`) yang dipakai. Urutan kolom bebas.
- `Keterangan` opsional (`ix.ket = hdr.indexOf("keterangan")`, `-1` jika tidak ada).
- Tidak ada alias: `Part Number`, `Qty Scan`, `No Unique`, `Waktu` tidak dikenal. Error mencantumkan header dari sheet terakhir yang diperiksa.

**Ekstraksi baris:**

```js
const u = r[ix.unique];
if (u == null || String(u).trim() === "") continue;      // tanpa Unique -> skip
const t = parseTime(r[ix.time]);
if (t == null) { bad++; continue; }                      // Time rusak -> bad++
const loc = String(r[ix.locator] ?? "").trim();
const ket = ix.ket < 0 || r[ix.ket] == null ? "" : String(r[ix.ket]).trim();
const pRaw = normPart(r[ix.part]);
const p    = normPartTrx(r[ix.part]);                    // buang suffix 4 digit
const mm   = pRaw.match(/\s+(\d{4})$/);
rows.push({ part:p, md:mm?mm[1]:"", hasMd:!!mm, qty:toQty(r[ix.qty]),
            unique:String(u).trim(), loc, t, ket, cats:trxCats(ket, loc) });
```

Kategori khusus `trxCats(ket, loc)` (`:116-123`):
- `move` jika keterangan diawali `MOVE` (regex `/^MOVE(?![A-Z])/i`).
- `throw` jika Locator persis `THROW`; `out` jika persis `OUT` (case-insensitive).
- Baris dengan kategori apa pun **tidak ikut** analisis; masuk `res.skip` (tab Move/Throw/Out).
- Baris dengan suffix MD tetap dicatat di `res.md` (dedupe global via `seenMd`) sebelum difilter kategori.

`minT`/`maxT` dihitung dari baris yang lolos. `parseTime` **tidak menerima** tanggal tanpa jam (`2026-11-25`) dan string angka serial (`"45000"`).

### 3.5 Inti perbandingan — `analyze(trxRows, tagRows)` (`:267-343`)

`analyze` dipanggil **per shift** di `run()` (`:447-475`), sehingga tidak ada pencocokan lintas shift. Berikut empat langkahnya:

#### Langkah 1 — Dedupe scan dan grouping by Unique (`:268-298`)

```js
const seen = new Set(), byU = new Map();
for (const r of trxRows) {
  const k = r.unique + "\u0001" + r.loc + "\u0001" + r.t;  // Unique + Locator + Waktu
  if (seen.has(k)) continue;                               // duplikat persis dibuang
  seen.add(k); scans++;
  const o = byU.get(r.unique);
  if (!o) byU.set(r.unique, { unique:r.unique, part:r.part, qty:r.qty,
                             loc:r.loc, t:r.t, t0:r.t, used:false });
  else {
    o.t0 = Math.min(o.t0, r.t);                            // waktu terawal
    if (r.t >= o.t) { o.part=r.part; o.qty=r.qty; o.loc=r.loc; o.t=r.t; }
  }                                                        // scan terakhir (t terbesar) menang
}
const recs = [...byU.values()].sort((a,b) => a.t0 - b.t0);  // urut waktu terawal
```

- `scans` = jumlah scan unik setelah dedupe `Unique+Locator+Waktu`.
- `unique` = `recs.length` = jumlah QR unik.
- Jika Unique sama dengan waktu berbeda, field Part/Qty/Locator/Waktu diambil dari baris terakhir dengan `t` terbesar; `t0` tetap yang terawal. Jika waktu sama persis, baris yang diproses belakangan menang (`>=`).

#### Langkah 2 — Cocokkan ITEM + QTY persis (`:299-310`)

```js
const queues = new Map();
for (const r of recs) {
  const k = r.part + "|" + r.qty;
  (queues.get(k) || queues.set(k, []).get(k)).push(r);      // antrian FIFO
}
const list = tagRows.map(t => {
  const qq = t.qty == null ? null : queues.get(t.item + "|" + t.qty);
  const u = qq && qq.length ? qq.shift() : null;           // ambil scan paling awal
  if (u) u.used = true;
  return { ...t, us:u ? [u] : [], status:u ? "ok" : "miss" };
});
```

Kunci = `PART yang sudah dibuang suffix 4 digit` + `|` + QTY (number). Master dengan `qty == null` tidak pernah masuk exact match. Kalau ada 2 baris master identik, masing-masing mengonsumsi satu scan dari antrian.

#### Langkah 3 — Fallback "Beda QR" (`:311-332`)

Untuk baris master yang masih `miss` dan punya QTY:

```js
const pool = recs.filter(r => !r.used && r.part === x.item);
if (!pool.length) continue;
let ch = pickSum(pool, x.qty);                 // cari subset dengan jumlah QTY pas
if (!ch) {                                     // greedy fallback
  ch = []; let acc = 0;
  for (const r of pool) {
    if (acc >= x.qty) break;
    ch.push(r); acc += r.qty || 0;
  }
}
ch.forEach(r => r.used = true);
x.us = ch; x.status = "bqr";
```

`pickSum` (`:244-264`) = DFS include/exclude pada scan dengan `qty > 0 && qty <= target`, berhenti pada kombinasi persis pertama atau setelah ~30.000 iterasi:

```js
const dfs = (i, sum, ch) => {
  if (best || iter++ > 30000) return;
  if (sum === target) { best = ch.slice(); return; }
  if (sum > target || i >= arr.length) return;
  ch.push(arr[i]); dfs(i+1, sum+arr[i].qty, ch); ch.pop();
  dfs(i+1, sum, ch);
};
```

Fallback greedy **bisa melebihi target** (tidak ada pengecekan `acc + qty <= target`), tetapi tetap diberi status `bqr`. Setelah itu `sumQ` dihitung dari scan yang terpakai.

#### Langkah 4 — Scan sisa / "Tidak di ID Tag" (`:333-342`)

```js
const bqrItems = new Set(list.filter(x => x.status === "bqr").map(x => x.item));
return {
  list,
  extra: recs.filter(r => !r.used && !bqrItems.has(r.part)),
  scans, unique: recs.length
};
```

Artinya: scan unused yang Part-nya pernah dipakai sebagai "Beda QR" **disembunyikan** dari tab "Tidak di ID Tag" (mencegah double count, tapi bisa menyembunyikan kelebihan QR nyata).

#### Contoh

Master: `ITEM=A QTY=10`, `ITEM=B QTY=5`. Scan: `(A,10,u1)`, `(A,4,u2)`, `(A,6,u3)`, `(B,9,u4)`.

| Baris master | Proses | Status |
|---|---|---|
| A 10 | Langkah 2 cocok dengan `u1` | `ok` |
| B 5 | Tidak ada exact. Pool unused part B = `u4` (qty 9). `pickSum` gagal (9>5), greedy ambil `u4` → 9 | `bqr`, `sumQ=9` |

Hasil "Sudah masuk" = 2 baris (`ok + bqr`), `extra` kosong.

### 3.6 Status, counter, chart, tampilan, ekspor

**Status:**

| Status | Arti | Badge UI | Ekspor |
|---|---|---|---|
| `ok` | Ada scan dengan Part + QTY persis, diambil FIFO | `OK` | `OK` |
| `bqr` | Tidak ada exact, tapi ada scan unused Part sama yang dijumlahkan | `OK` | `Beda QR` |
| `miss` | Tidak ada exact/fallback (termasuk QTY master kosong) | `Belum masuk` | `Belum masuk` |

"Sudah masuk" pada statistik/chart = `ok + bqr`.

**Counter `run()` (`:426-532`):**
- `per[s].tag` = jumlah baris master setelah filter MC/TAB_IN/header (termasuk tanpa QTY).
- `per[s].ok/bqr/miss` = hasil `analyze`.
- `per[s].scans` = scan unik setelah Move/Throw/Out dibuang; `per[s].unique` = QR unik.
- `per[s].mc` / `per[s].tin` = baris MC / TAB_IN.
- Info tambahan: `"N baris tag tanpa QTY dihitung belum masuk."`, `"N baris scan dilewati (Time tidak terbaca)."`, peringatan TAB_IN, dan `"Shift X: tidak ada ITEM di sheet Y."`.
- `res = { shifts, per, list, extra, skip, tabin, md, sheet }`.

**Chart (`renderChart`, `:357-407`):** batang per shift "Sudah masuk" (`ok+bqr`) dan "Belum masuk" (`miss`), skala `niceTop` (step 1/2/5/10 × pangkat 10), label persentase `round(in/tag*100)% masuk`, tombol filter shift jika lebih dari satu shift.

**Tabel (`rows`, `:653-864`):** kolom per tab:

| Tab | Kolom |
|---|---|
| `all/ok/miss` | `[Shift?], ITEM, QTY, KET, Status, Unique, Locator, Waktu` |
| `bqr` | `[Shift?], ITEM, QTY, KET, QR, Qty scan, Unique, Locator, Waktu` |
| `move/throw/out` | `[Shift?], Unique, Part, Qty, Locator, Waktu, Keterangan` |
| `extra` | `[Shift?], Unique, Part, Qty, Locator, Waktu` |
| `tabin` | `[Shift?], ITEM, QTY, KET` |
| `md` | `[Shift?], Part, No. MD, Qty, Unique, Locator, Waktu` |

Kolom `Shift` hanya muncul jika lebih dari satu shift. Tidak ada sorting interaktif; sorting hanya internal (waktu, filter values, daftar file). Toggle kolom Unique/KET via helper `tog()`.

**Filter:** search `#q` (case-insensitive, gabungan teks sel tampil), popup filter kolom ala Excel (single-select, opsi `(Pilih Semua / Reset)`), chip filter aktif. Filter **equality exact**, bukan substring. Filter/search tidak memengaruhi statistik, chart, maupun ekspor. `filterMd` bisa tetap aktif lintas tab.

**Ekspor (`download`, `:1007-1073`):** file `Cek_<sheet>.xlsx`, 6 sheet, **tidak** mengikuti tab/search/filter:

| Sheet | Kolom |
|---|---|
| `Hasil` | `Shift, ITEM, QTY, KET, Status, QR, Qty scan, Unique, Locator, Waktu` |
| `Beda QR` | sama, hanya baris `bqr` |
| `Tidak di ID Tag` | `Shift, Unique, Part, Qty, Locator, Waktu` |
| `Move-Throw-Out` | `Shift, Unique, Part, Qty, Locator, Waktu, Keterangan, Jenis` |
| `TAB_IN` | `Shift, ITEM, QTY, KET` |
| `ITEM MD` | `Shift, Part, No. MD, Qty, Unique, Locator, Waktu` |

**Reset:**
- `#rtrx` → `resetTrx()` (`:1186`): kosongkan `files`, `res`, filter, `autoMsg`; **tidak** menghapus `tagWB`, `tabIn`, `q`, `tab`, `sf`, `uOpen`, `kOpen`.
- `#home` → `resetAll()` (`:1197`): reset hampir semua state, **kecuali** `tabIn`, `fid`, `uOpen`, `kOpen`.

---

## 4. Halaman OUT: Cek Tally Sheet vs Scan OUT

File: `Monitoring_Out.html`, `private/Monitoring_Out.js` (2124 baris).

Perbedaan mendasar: perbandingan memakai **pool QTY per Part per shift**, bukan pasangan QR per barang. Konsep tambahan: **THROW**, **RELABEL**, **OUT PREPARE**, pengecualian **TAB_IN**, dan pemilihan **satu file scan** lewat folder + dropdown.

### 4.1 UI dan state

**UI (HTML):**
- `#dz1` / `#f1` → upload file **Tally Sheet** (`.xlsx,.xlsm,.xls`).
- `#dz2` → kotak **Scan Transaksi**: klik/Enter/Space → `showDirectoryPicker`, atau drag folder. Tombol `#rtrx` reset scan.
- `#trxwrap` / `#trxsel` → dropdown berisi file scan yang ditemukan di folder; `#trxmsg` info jumlah file.
- `#dz3` / `#f3` → upload TAB_IN (`Data.xlsx`).
- `#sheet` → dropdown sheet Tally; `#btnAuto`, `#resetPath`; `#out`, `#res`, `#filterPop`.

**State utama (`:23-42`):**

```js
let tabIn = { set:new Set(), n:0, err:"" };
let tallyWB = null, tallySheets = [], tallyByName = new Map();
let files = [], fid = 0, res = null, tab = "all", q = "", sf = "all";
let autoMsg = "", manualSheet = "", lastTallyErr = "";
let scanCatalog = [], scanDir = null, scanBusy = false, scanSkipped = 0;
let filterPart = "", filterStatus = "", activePopCol = null;
```

- `tallySheets` = metadata sheet valid; `tallyByName` = lookup cepat.
- `scanCatalog` = katalog `{n, handle, lvl, meta}` hasil scan folder; `manualSheet` = sheet pilihan manual (override otomatis).
- `filterStatus` dan `activePopCol` adalah state mati (tidak pernah di-set oleh UI).

### 4.2 Cara memasukkan data

#### Upload manual (`:1689-1713`)

`bindDrop` dipasang untuk `#f1` → `loadTally` dan `#f3` → `loadTabInUp`. Tidak ada input file `#f2` di HTML OUT.

#### Folder Scan (`:1506-1570`)

Klik `#dz2` → `pickScanFolder()`:

```js
if (!window.showDirectoryPicker) { showErr("Browser ini tidak mendukung akses folder..."); return; }
const dir = await window.showDirectoryPicker({ id: "scan", mode: "read" });
await loadScanDir(dir);
```

Drag folder (`:1524`) memakai `DataTransferItem.getAsFileSystemHandle()`; hanya `kind === "directory"` yang diterima. Firefox tidak mendukung API ini.

`collectScanHandles(dir, depth, out, cap, lvl)` (`:1424`) melakukan traversal rekursif maksimal **depth 4**, batas **5000 file**, ekstensi `.xlsx/.xlsm/.xls/.csv`, skip file `~$...`. `lvl` dipakai untuk memilih file paling dangkal kalau ada duplikat.

`loadScanDir(dir)` (`:1453`) memfilter file dengan `scanMeta(name)` (`:1388`):
- Harus ada `shift 1` atau `shift 3` (`Shift 2` ditolak → masuk `skipped`).
- Tanggal `DD-MM-YYYY` / `DD_MM_YYYY` / `YYYY-MM-DD` (tahun 2 digit +2000), divalidasi kalender.
- Key unik = `dateKey + "-" + shift`; duplikat → ambil `lvl` terkecil.
- Katalog di-sort tanggal **terbaru dulu**, lalu shift ascending.
- Jika kosong: error *"Tidak ada file scan berformat tanggal + 'Shift1'/'Shift3' di folder ..."*.

`renderScanSelect()` mengisi `#trxsel` dengan opsi `Pilih file scan…` + label seperti `"07 Mei 2026 Pagi/shift 1"`. `applyScanSelection()` (`:1549`) mengambil `entry.handle.getFile()`, mengosongkan `files`, lalu `loadTrx([file])`. Jadi **hanya satu file scan yang aktif** pada satu waktu; memilih placeholder (`value=""`) tidak menghapus data lama.

#### Input Otomatis (`:1842-2124`)

1. Cek `showDirectoryPicker`; `st()` adalah **no-op**.
2. Jam `07–15 → shift 1`, **`15–23 → tetap shift 1`** (beda dengan IN yang memakai shift 2), `23–07 → shift 3`. `sd` = hari ini / kemarin jika jam `<07`.
3. `tgt = sheetDateOf(sd)` = **`sd - 1 hari`** (sheet Tally = persiapan hari sebelumnya); `sat = weSat(tgt, 3)`.
4. `getRoot("tally", "Folder Tally Sheet ...")` (nama folder bebas) dan `getRoot("monitoring", ...)`. Folder Monitoring harus punya subfolder `Data`, kalau tidak handle dilupakan + error.
5. `Promise.all([findTally(tallyRoot, sat), findTabIn(mon)])`.
   - `findTally` (`:1957`): traversal depth 3; filter `TALLY_FILE_RE = /^(?:tally[\s_-]*sheet|week)(?![a-z])/i`; skor `matchDate` 2 (tanggal lengkap) / 1 (pola `WE <dd>`); tie-break prioritas `tally_sheet` > `week`, lalu `lastModified`.
6. `resetTrx()` → `loadTally([tallyFile])` → `loadTabInUp([tabFile])`.
7. `loadScanFolderFor(data, sd, sh)` (`:2023`): cari folder langsung di bawah `Data` dengan `matchDate(e.n, sat) === 2`, pilih file di dalamnya yang `dateKey === ymd(sd)` dan shift cocok, lalu `applyScanSelection()`.
8. Jika tidak ada, fallback maksimal **14 hari** dari tanggal sheet Tally yang `< tgt`, konversi ke `sheetDate + 1`.
9. Error non-Abort masuk `#err`; `AbortError` diterjemahkan ke `st("Dibatalkan.")` yang tidak terlihat.

`findTrx` (`:1989`) ada tetapi **tidak pernah dipanggil** — sisa implementasi lama.

### 4.3 Cara ambil item master (Tally Sheet)

#### Nama sheet = metadata (`:244-280`)

Pola ketat:

```js
/^(MINGGU|SENIN|SELASA|RABU|KAMIS|JUMAT|SABTU)\s+(PAGI|MALAM)\s+(\d{1,2})\s*[._\-\/ ]?\s*(\d{1,2})\s*[._\-\/ ]?\s*(\d{4})$/
```

`SHIFT_OF = { PAGI:1, MALAM:3 }`; `HARI_OFF = { SABTU:0, JUMAT:1, ..., MINGGU:6 }`.

Tanggal sheet dihitung: `we = DD/MM/YYYY` (Week Ending Sabtu), lalu `date = we - HARI_OFF[hari]`. Metadata: `{name, day, shift, we, date, key: ymd(date), weKey: ymd(we)}`. Sheet valid di-sort by `date`, lalu `shift`.

#### Pemetaan file scan → sheet (`:606-639`)

- `autoSheetFor(f)`: `key = ymd(sheetDateOf(f.fdate))` = tanggal scan **− 1 hari**, shift sama.
- `autoSelect()` mengosongkan `manualSheet`, mengisi `f.sheet` untuk file shift 1/3 yang cocok, dan men-set dropdown ke sheet pertama. Jika ada yang tidak cocok: `"Sheet <DD-MM-YYYY> Shift N tidak ada, pilih manual"`.
- `sheetForFile(f)`: `manualSheet` menang dulu (asal shift sheet sama), baru `f.sheet`.
- `run()` (`:676-683`): untuk tiap shift, file di-sort by nama; **sheet pertama yang valid dipakai untuk seluruh shift**.

#### Kolom tetap dua blok — `TALLY_COLS` (`:247-250`)

```js
const TALLY_COLS = [
  { pi:3,  qi:7,  ki:8,  label:"Kiri"  },  // Part di D, Qty di H, Keterangan di I, Line di B
  { pi:13, qi:17, ki:18, label:"Kanan" },  // Part di N, Qty di R, Keterangan di S, Line di L
];
```

Header `PART NUMBER` / `PART NO` hanya dipakai untuk **menghitung nomor halaman cetak** (`pageAt`) dan dilewati — bukan untuk memetakan kolom.

#### `parseTally(wb, name)` — `:282-333`

```js
TALLY_COLS.forEach((b, bi) => {
  for (let r = rg.s.r; r <= rg.e.r; r++) {
    const raw = val(r, b.pi);
    if (raw == null) continue;
    const part = normPart(raw);
    if (!part || isHdr(part)) continue;
    const qty = toQty(val(r, b.qi));
    if (qty == null) { noQty++; continue; }          // dilewati
    const ket = String(val(r,b.ki) ?? "").trim();
    const po  = String(val(r,b.pi-2) ?? "").trim();  // Line
    rows.push({ blok:b.label, part, qty, ket, po, page:pageAt[r], bi, r });
  }
});
rows.sort((a,b) => a.page - b.page || a.bi - b.bi || a.r - b.r);
```

- Urutan baca = **halaman cetak → blok Kiri sebelum Kanan → nomor baris**. Urutan ini penting karena pool OUT dikonsumsi berurutan.
- Baris tanpa QTY dilewati (tidak ikut analisis) dan dihitung di `noQty`.
- `map` agregat per Part dikembalikan tetapi **tidak dipakai** `run()`; Part yang muncul berkali-kali tetap menghasilkan satu baris hasil per kemunculan.
- Duplikat master **tidak** dihilangkan.

### 4.4 Cara ambil data Scan OUT

`parseTrx` (`:155-212`) identik dengan halaman IN: sheet pertama dengan header baris pertama `part, qty, unique, locator, time` (keterangan opsional); baris tanpa Unique dilewati; Time rusak → `bad++`. Field yang disimpan: `{part: normPartTrx(...), qty, unique, loc, t, ket}`. Tidak ada kategori Move/MD seperti di IN.

### 4.5 Klasifikasi status scan (`:123-141`)

```js
const isThrow       = r => /throw/i.test(r.ket || "");
const isOutPrepare  = r => /out\s*prepare/i.test(r.loc || "") ||
                           /out\s*prepare/i.test(r.ket || "") ||
                           /^prepare$/i.test((r.loc||"").trim()) ||
                           /^prepare$/i.test((r.ket||"").trim()) ||
                           (r.loc.toUpperCase() === "OUT" && /prepare/i.test(r.ket || ""));
const isOutRow      = r => !isOutPrepare(r) && (r.loc.toUpperCase() === "OUT" || isThrow(r));
const isRelabel     = r => /(^|[^a-z])re([^a-z]|$)/i.test(r.ket || "");
```

`getTrxStatus()` prioritas: `OUT PREPARE` → `RE` → `THROW` → `OUT`. `RE` harus kata utuh (`RELABEL`/`RETURN` tidak ikut). **THROW dihitung sebagai OUT** tapi dicatat terpisah; **OUT PREPARE tidak mengurangi Tally** (hanya ditampilkan di detail).

### 4.6 Inti perbandingan

#### `analyzeOut(rows)` — `:336-357` (dedupe + RELABEL)

```js
const byU = new Map();
for (const r of rows) {
  const o = byU.get(r.unique);
  if (!o) byU.set(r.unique, { ...r });
  else if (r.t >= o.t) Object.assign(o, r);      // Unique terakhir menang (global lintas file & shift)
}
const finals = [...byU.values()];
const relabelByShift = new Map();
for (const r of rows) {                          // RELABEL dari baris MENTAH, bukan finals
  if (!isRelabel(r)) continue;
  ... o.qty += r.qty || 0; o.rows.push(r);
}
```

Dedupe Unique **global lintas shift** (berbeda dengan IN yang per shift). RELABEL sengaja dihitung dari `rows` mentah, sedangkan pool OUT dari `finals` yang sudah dedupe.

#### `compareShift(tallyRows, finals, relabelMap, skip, shift)` — `:363-527`

**Langkah 1 — Bangun pool per Part:**

```js
// OUT (termasuk THROW)
o.qty += r.qty || 0;  if (isThrow(r)) o.thr += r.qty || 0;
// OUT PREPARE (tidak masuk pool)
p.qty += r.qty || 0;
// Pool:
p = { out:o.qty, throw:o.thr, relabel:rl.qty, prepare:pr.qty,
      start: Math.max(0, o.qty - rl.qty) };
p.left = p.start;
```

Pool hanya dibentuk untuk Part yang ada di `outMap` atau `prepMap`. Part yang **hanya** punya RELABEL tidak mendapat pool.

**Langkah 2 — Konsumsi baris Tally berurutan:**

```js
const before = p.left;
const take   = Math.min(t.qty, before);            // sebagian boleh
const short  = t.qty - take;
p.left -= take;
status: short === 0 ? "out" : "belum";
k: short === 0 ? (p.throw ? "Termasuk Throw " + nf(p.throw) : "")
   : (p.out === 0 && !p.relabel ? "Belum ada scan OUT" : "Kurang " + nf(short)) + thrNote(p);
```

Pool tidak direset antar baris dengan Part sama. Baris Tally tidak digabung: tiap baris mengurangi pool. **Sudah Out** jika seluruh qty terpenuhi (`short === 0`), termasuk kalau sumbernya THROW. **Belum Out** jika masih kurang `short`.

**Langkah 3 — TAB_IN cross-check (`:420-442`, `:483-505`):**
- Baris Tally dengan Part di `tabIn.set` tidak dikonsumsi; masuk `excluded` dengan status `tin`, keterangan `"Dikecualikan (TAB_IN)"`, `net = pe.start`.
- Part TAB_IN tanpa baris Tally tetapi masih punya sisa pool juga masuk `excluded` (`tally: null`). Jika pool habis, tidak ditampilkan.

**Langkah 4 — Sisa pool → `extra` (`:479-525`):**
- Jika `p.left > 0` dan bukan TAB_IN, masuk `extra` dengan keterangan `"Sisa OUT (Tally sudah terpenuhi)"` atau `"Tidak ada di Tally"`.

Return: `{ items, extra, excluded, throwQty, prepareQty }`.

**Contoh:**

Tally: baris1 `Part=A Qty=10`, baris2 `Part=A Qty=5`. Scan Shift 1: OUT A 8, OUT A 4 (THROW 4), RE A 2, PREPARE A 3, OUT B 6.

| Perhitungan | Nilai |
|---|---|
| `out` A | 8 + 4 = 12 (termasuk `throw = 4`) |
| `relabel` A | 2 |
| `start` A | `max(0, 12 - 2) = 10` |
| Baris1 (10) | `take=10`, `short=0` → **Sudah Out**, keterangan `Termasuk Throw 4`; `left=0` |
| Baris2 (5) | `take=0`, `short=5` → **Belum Out**, `Kurang 5 · Throw 4` |
| B | `out=6`, tidak ada di Tally → `extra` "Tidak ada di Tally", sisa 6 |
| PREPARE A 3 | ditampilkan di detail, tidak menambah pool |

### 4.7 Counter, chart, tampilan, ekspor

**Counter `run()` (`:641-762`):**
- `usable = files.filter(f => f.shift === 1 || f.shift === 3)`; Shift 2 diabaikan.
- `allRows` dari semua file usable → `analyzeOut()` (dedupe global).
- Per shift: `tag = items.length`, `out`, `miss`, `extra`, `tin`, `scans`, `unique`, `rawOut/finalOut`, `rawPrep/finalPrep`.
- Karena `finals` sudah dedupe, `scans === unique` selalu.
- `res` juga berisi `scans`, `unique`, `rawOut`, `finalOut`, `rawPrep`, `finalPrep`, `relabelQty`, `throwQty`, `prepareQty`, `finals`.
- Info: baris Tally tanpa Qty dilewati, Time rusak, peringatan TAB_IN, sheet tidak ada.

**Chart (`renderChart`, `:541-605`):** batang per shift `out` / `miss`, label `% sudah out`, tombol `Semua / Shift 1 / Shift 3`, catatan `#cnote`: Part sisa OUT, Part dikecualikan TAB_IN, qty RELABEL dikurangkan, qty THROW dihitung sebagai OUT, qty OUT PREPARE belum keluar.

**Tabel (`rows`, `:896-1105`):**

| Tab | Kolom |
|---|---|
| `shift_out` | `[Shift], Part, Unique, Qty, Locator, Waktu, Status, Keterangan` |
| `extra` | `[Shift], Part, Qty OUT, RELABEL, Sisa OUT, Status` |
| `tin` | `[Shift], Part, Line, Qty Tally, Qty OUT, RElabel, Sisa OUT, Status` |
| `all/out/belum` | `[Shift], Part, Line, Qty Tally, Terpenuhi, Kurang, Status` |

Klik baris menampilkan panel detail (`detailHTML`, `:772`): Tally, OUT, OUT PREPARE, RELABEL, THROW, dan Pool OUT (`OUT N − RELABEL N = net`, `sebelum`, `dipakai`, `sisa`). Filter Part persis via popup ala Excel; search `#q` hanya memanggil `rows(false)` (statistik/chart tidak berubah).

**Ekspor (`download`, `:1269-1371`):** file `Cek_OUT.xlsx`, 4 sheet:

| Sheet | Kolom (ringkas) |
|---|---|
| `Hasil` | `Shift, Part, Line, Qty Tally, Terpenuhi, Kurang, Status, Keterangan, Qty OUT PREPARE, Throw (sudah termasuk OUT), Pool OUT (OUT-RELABEL), Pool sebelum baris, Pool sisa`, + rincian Tally/OUT/PREPARE/RELABEL/THROW |
| `Sisa OUT` | `Shift, Part, Qty OUT, Qty OUT PREPARE, RELABEL, Throw, Sisa OUT, Status`, + rincian |
| `TAB_IN` | mirip `Hasil` + Qty OUT/RELABEL/Throw |
| `Scan OUT` | `Shift, Part, Qty, Unique, Locator, Waktu, Status, Keterangan, File` |

Fungsi `tallyTxt`, `outTxt`, `relTxt`, `thrTxt`, `prepTxt` menggabungkan detail jadi string `"unique qty [loc]"` dipisah `; `.

**Reset:**
- `#rtrx` → `resetTrx()` (`:1649`): `files=[]`, `res=null`, `autoMsg=""`, `manualSheet=""`; **katalog `scanCatalog` sengaja tetap** agar dropdown bisa dipakai ulang.
- `#home` → `resetAll()` (`:1658`): semua state UI + katalog + filter dihapus; handle IndexedDB tidak dihapus.

---

## 5. Perbedaan IN vs OUT

| Aspek | IN | OUT |
|---|---|---|
| Master | ID Tag, sheet angka `DDMM` | Tally Sheet, sheet `HARI PAGI/MALAM DD MM YYYY` |
| Kolom master | `TAGCOLS[shift]`: A/B/C, G/H/I, L/M/N | 2 blok tetap: D/H/I (+ Line B) dan N/R/S (+ Line L) |
| Shift | 1, 2, 3 | 1 dan 3 saja |
| Jam 15–23 (auto) | Shift 2 | Shift 1 |
| Sumber scan auto | File `Trx_Current_*_ShiftN.xlsx` (3 shift) | Folder `WE_ ...` di `Data` → dropdown → 1 file |
| IndexedDB | `idtag_auto`, key `rekap`/`monitoring` | `tally_auto`, key `tally`/`monitoring` |
| Dedupe Unique | Per shift, `Unique+Locator+Waktu` lalu `Unique` (terakhir menang) | Global lintas file & shift (terakhir menang) |
| Metode cocok | Antrian FIFO `PART|QTY` persis + fallback `pickSum` "Beda QR" | Pool QTY per Part per shift, dikonsumsi berurutan (`min(qty, left)`) |
| Status | `OK`, `Beda QR`, `Belum masuk` | `Sudah Out`, `Belum Out`, `Sisa OUT`, `Dikecualikan TAB_IN`; status scan `OUT/THROW/RE/OUT PREPARE` |
| Konsep tambahan | MC, MD, Move/Throw/Out skip | THROW, RELABEL, OUT PREPARE, pool sebelum/dipakai/sisa |
| Pemetaan sheet | `DDMM` dari tanggal `files[0]` | tanggal scan − 1 hari + shift |
| Grafik | `ok+bqr` vs `miss` | `out` vs `miss` + catatan RELABEL/THROW/PREPARE |
| Ekspor | `Cek_<sheet>.xlsx`, 6 sheet | `Cek_OUT.xlsx`, 4 sheet |
| Input scan manual | `<input multiple>` + drop file | Folder picker + dropdown, tanpa input file |

---

## 6. Edge cases, heuristik, dan jebakan

1. **Master tidak punya deteksi header dinamis.** Kolom selalu indeks absolut. Header bergeser → salah baca.
2. **Header scan harus di baris pertama sheet.** Tidak ada pencarian baris header.
3. **Suffix MD tidak simetris.** `normPartTrx` hanya dipakai di scan. Master dengan suffix 4 digit tidak akan cocok.
4. **`toQty` membuang koma, bukan titik.** `"1,234"` → `1234`; `"1.234"` → `1.234`.
5. **`parseTime` menolak tanggal tanpa jam dan string serial.** Baris tersebut masuk hitungan `bad`.
6. **Normalisasi minimal.** Tidak ada collapse spasi internal / normalisasi unicode. Unique case-sensitive.
7. **Duplikat master tidak dihilangkan** (dua halaman). Duplikat scan dihilangkan (IN: 2 tahap; OUT: by Unique).
8. **IN — timestamp sama → baris belakangan menang** (`>=`). `t0` tetap waktu terawal.
9. **IN — `pickSum` dibatasi ~30.000 simpul**, pool besar bisa gagal dan jatuh ke greedy.
10. **IN — greedy Beda QR bisa overshoot** QTY master, status tetap `bqr`.
11. **IN — QTY master 0 bisa jadi `bqr` dengan 0 QR** (`pickSum` tidak punya kandidat, greedy langsung break di `acc >= 0`).
12. **IN — `bqrItems` menyembunyikan sisa scan** dengan Part yang pernah jadi Beda QR dari tab "Tidak di ID Tag".
13. **IN — TAB_IN hanya mengecualikan sisi master**; scan item TAB_IN tetap diproses dan biasanya muncul di "Tidak di ID Tag".
14. **IN — MD dicatat sebelum filter kategori**, dedupe `seenMd` global lintas shift. Item MD dengan keterangan MOVE/Locator THROW/OUT muncul di sheet `ITEM MD` **dan** `Move-Throw-Out`.
15. **IN — `autoSelect` memakai `files[0]`** (sort by shift lalu nama), bukan file terbaru.
16. **IN — tab `bqr/extra/tabin/move/throw/out` tidak punya tombol UI**, tapi tetap diekspor.
17. **IN — `resetAll` tidak menghapus TAB_IN**; `fid` tidak pernah direset.
18. **OUT — dedupe Unique global lintas shift** bisa mengurangi pool shift sebelumnya kalau QR sama muncul di dua shift.
19. **OUT — RELABEL dari data mentah, OUT dari data dedupe** (inkonsistensi yang disengaja).
20. **OUT — THROW menambah pool**, sehingga Tally bisa berstatus Sudah Out dari scan THROW (diberi catatan).
21. **OUT — Part yang hanya punya RELABEL tanpa OUT/prep tidak membentuk pool**, jadi RELABEL-nya tidak berpengaruh.
22. **OUT — `applyScanSelection()` dengan value `""` diam saja** (tidak mengosongkan hasil).
23. **OUT — `sheetForFile` dengan `manualSheet` dipakai untuk seluruh shift**, pilihan manual hilang saat file baru dimuat.
24. **OUT — kode mati:** `TALLY_DIR_NAME`, `maxT`, `activePopCol`, `filterStatus`, `updatePartSelect()` (menarget `#filterPartSelect` yang tidak ada), `findTrx()`, `scanDir`, `map` dari `parseTally`.
25. **Kedua halaman — `st()` no-op**, sehingga semua pesan progres/ringkasan Input Otomatis tidak terlihat; hanya `#err` dan perubahan data.
26. **Kedua halaman — `RM` dibaca sekali saat load**; perubahan preferensi reduced motion saat runtime tidak terdeteksi. Animasi 550 ms (statistik) / 320 ms (reveal) / 200 ms (hapus file) dilewati jika `RM`.
27. **Semua waktu ditampilkan UTC** (`fmt` memakai `toISOString`).
28. **Filter/search tidak memengaruhi ekspor** (keduanya); ekspor seluruh `res`.
29. **`download()` IN memakai `res.sheet` untuk nama file**; sheet berbeda dengan nama sama bisa menimpa unduhan.

---

## 7. Panduan operasional singkat

### Halaman IN
1. Klik/seret file **ID Tag** ke kotak pertama, **Scan Transaksi** (boleh banyak) ke kotak kedua, **TAB_IN / Data.xlsx** ke kotak ketiga.
2. Pilih sheet `DDMM` yang sesuai (otomatis dari tanggal file scan pertama) di dropdown **Sheet ID Tag**.
3. Lihat statistik `Total ID Tag / Sudah masuk / Belum masuk` dan grafik per shift. Klik batang/shift untuk filter.
4. Buka hasil → tab `Semua / Sudah masuk / Belum masuk / ITEM MD`. Klik baris/chip/filter kolom untuk menyaring.
5. Klik **Unduh .xlsx** untuk export seluruh hasil (6 sheet).
6. Alternatif: klik **Input Otomatis** (Chrome/Edge) untuk mengambil file dari network share; path tersimpan di IndexedDB. Tombol `⟳` untuk melupakan path.

### Halaman OUT
1. Klik/seret file **Tally Sheet** ke kotak pertama, **TAB_IN** ke kotak ketiga.
2. Klik kotak **Scan Transaksi** lalu pilih folder, atau seret folder ke kotak tersebut. Pilih file scan yang diinginkan di dropdown (`tanggal + shift`).
3. Pilih sheet Tally `HARI PAGI/MALAM DD MM YYYY` (otomatis dari tanggal scan − 1 hari dan shift).
4. Lihat statistik `Baris Tally / Sudah Out / Belum Out` dan grafik. Buka baris untuk melihat rincian **Pool OUT** (OUT − RELABEL = net, sebelum, dipakai, sisa).
5. **Unduh .xlsx** menghasilkan `Cek_OUT.xlsx` (4 sheet).
6. **Input Otomatis** mengambil Tally + Tab In + folder `WE_` dari share; `⟳` melupakan path.

---

## 8. Peta fungsi dan nomor baris

### IN — `private/NEW_Monitoring_Transaksi.js`

| Baris | Fungsi | Peran |
|---:|---|---|
| 12 | `TAGCOLS` | Kolom tetap master per shift |
| 73 / 99 | `parseTime` / `fmt` | Konversi & format waktu UTC |
| 101-106 | `normPart` / `normPartTrx` | Normalisasi Part + buang suffix MD |
| 107 | `toQty` | Normalisasi QTY |
| 113-123 | `isNumSheet`, `isMC`, `trxCats` | Filter sheet, MC, kategori scan |
| 125 | `parseTrx` | Ekstrak baris scan |
| 190 / 199 | `guessShift` / `fileDate` | Tebak shift & tanggal dari nama file |
| 206 | `parseTag` | **Ambil item master ID Tag** |
| 244 | `pickSum` | Cari kombinasi QTY pas (DFS) |
| 267 | `analyze` | **Inti perbandingan IN** |
| 357 | `renderChart` | Grafik per shift |
| 411 | `autoSelect` | Pilih sheet `DDMM` otomatis |
| 426 | `run` | Orkestrasi hitung + `res` |
| 571 / 581 | `filteredRows` / `getFilterValues` | Filter tabel & nilai popup |
| 599 / 653 | `render` / `rows` | Tampilan statistik & tabel |
| 866 / 896 | `updateFilterChips` / `openFilterPop` | Chip & popup filter ala Excel |
| 958 / 970 | `setTabIn` / `tabInParts` | Baca daftar TAB_IN |
| 1007 | `download` | Ekspor 6 sheet |
| 1118 / 1149 | `loadTag` / `loadTrx` | Upload master & scan |
| 1186 / 1197 | `resetTrx` / `resetAll` | Reset |
| 1232 | `bindDrop` | Input file + drag & drop |
| 1401 / 1410 / 1417 | `collect` / `weSat` / `matchDate` | Traversal & pencarian tanggal |
| 1439 | `getRoot` | Handle folder + IndexedDB |
| 1476 / 1516 / 1525 | `findIdTag` / `findTabIn` / `findTrx` | Pencarian file otomatis |
| 1560 | `autoInput` | Orkestrasi Input Otomatis |

### OUT — `private/Monitoring_Out.js`

| Baris | Fungsi | Peran |
|---:|---|---|
| 8 | `TALLY_FILE_RE` | Pola nama file Tally |
| 89 / 115 | `parseTime` / `fmt` | Waktu UTC |
| 117-134 | `normPart`, `normPartTrx`, `isThrow`, `isOutPrepare`, `isOutRow`, `isRelabel` | Normalisasi & klasifikasi scan |
| 136 | `getTrxStatus` | Status `OUT/THROW/RE/OUT PREPARE` |
| 155 | `parseTrx` | Ekstrak baris scan |
| 214 / 223 | `guessShift` / `fileFullDate` | Shift & tanggal file |
| 238 | `sheetDateOf` | Tanggal sheet = scan − 1 hari |
| 245-250 | `HARI_OFF`, `SHIFT_OF`, `TALLY_COLS` | Metadata sheet & kolom master |
| 254 / 277 | `tallyMeta` / `tallySheetsOf` | Validasi & urutan sheet Tally |
| 282 | `parseTally` | **Ambil item master Tally Sheet** |
| 336 | `analyzeOut` | **Dedupe Unique global + agregat RELABEL** |
| 363 | `compareShift` | **Inti perbandingan OUT (pool QTY)** |
| 541 | `renderChart` | Grafik per shift + catatan |
| 606-639 | `autoSheetFor`, `sheetForFile`, `autoSelect` | Pemetaan sheet |
| 641 | `run` | Orkestrasi hitung + `res` |
| 772 / 896 | `detailHTML` / `rows` | Panel detail & tabel |
| 1106 / 1166 | `getAvailableParts` / `openFilterPop` | Filter Part ala Excel |
| 1222 / 1233 | `setTabIn` / `tabInParts` | TAB_IN |
| 1269 | `download` | Ekspor `Cek_OUT.xlsx` (4 sheet) |
| 1388 / 1424 / 1453 | `scanMeta` / `collectScanHandles` / `loadScanDir` | Katalog file dari folder |
| 1506 / 1524 / 1549 | `pickScanFolder` / `dropScanFolder` / `applyScanSelection` | Pilih folder & file scan |
| 1571 / 1611 | `loadTally` / `loadTrx` | Upload master & scan |
| 1649 / 1658 | `resetTrx` / `resetAll` | Reset |
| 1879 / 1886 | `weSat` / `matchDate` | Week Ending & skor tanggal |
| 1907 | `getRoot` | Handle folder + IndexedDB |
| 1957 / 1981 / 2023 | `findTally` / `findTabIn` / `loadScanFolderFor` | Pencarian file otomatis |
| 2040 | `autoInput` | Orkestrasi Input Otomatis |

---

> Catatan: nomor baris di atas merujuk kepada file pada saat dokumen ini dibuat. Jika kode diubah, gunakan nama fungsi sebagai referensi utama.
