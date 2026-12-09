# printQRNew: Print QR/Struk DO ke Thermal 80mm (Next.js + Supabase + Vercel)

## 0. Prinsip dasar (baca dulu)

Tidak ada "koneksi ke printer" di kode web. Satu-satunya jalur: `window.print()` -> dialog print browser -> driver Epson di OS.

Artinya, kalau "tidak connect", penyebabnya hanya ada di salah satu dari 3 layer:

| Layer | Gejala | Penyebab umum |
|---|---|---|
| 1. CSS / DOM | Print preview (Ctrl+P) **kosong** atau berisi UI web | Print section ikut `display:none`, atau tertutup wrapper layout |
| 2. Timing React | Preview kosong / QR belum muncul saat dialog terbuka | `print()` dipanggil sebelum React selesai render atau QR belum di-load |
| 3. Driver / OS | Preview **benar**, tapi struk tidak keluar / terpotong / blank | Printer salah dipilih, paper size bukan roll 80mm, scale bukan 100% |

**Aturan diagnosa:** selalu cek preview dulu. Preview benar = bukan salah kode, tapi layer 3.

---

## 1. Struktur file

```
app/
  globals.css            <- CSS print (bagian 2)
  print-test/page.tsx    <- halaman uji dengan data dummy (bagian 5)
components/
  PrintRoot.tsx          <- struk + QR, di-portal ke <body> (bagian 3)
hooks/
  useThermalPrint.ts     <- logika print + afterprint (bagian 4)
```

Install:

```bash
npm i qrcode
npm i -D @types/qrcode
```

---

## 2. CSS print (`app/globals.css`)

```css
/* Di layar: print root tidak terlihat */
#print-root { display: none; }

@media print {
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
  }

  /* Sembunyikan SEMUA anak langsung body kecuali print-root.
     Ini sebabnya print-root HARUS di-portal ke body (bagian 3). */
  body > *:not(#print-root) {
    display: none !important;
  }

  #print-root {
    display: block !important;
    position: absolute;
    top: 0;
    left: 0;
    width: 76mm;            /* area cetak aman untuk kertas 80mm */
    padding: 0 2mm;
    margin: 0;
    background: #fff;
    color: #000;
  }

  #print-root img.qr {
    image-rendering: pixelated;   /* QR tajam, tidak di-smooth */
    display: block;
  }

  @page {
    margin: 0;
    size: 80mm auto;   /* dukungan "auto" beda-beda tiap browser/driver; ukuran roll final tetap ditentukan driver */
  }
}
```

Jangan pakai Tailwind `hidden print:block` untuk print root. Pakai CSS di atas supaya perilakunya persis seperti kode lama (yang terbukti jalan).

---

## 3. Komponen struk (`components/PrintRoot.tsx`)

Kenapa `createPortal` ke `document.body`: kalau print root berada di dalam layout/wrapper Next.js, aturan `body > *:not(#print-root)` akan ikut menyembunyikannya. Portal membuatnya jadi anak langsung `body`.

```tsx
'use client'
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'

export type DOItem = { part_number: string; qty: number | string; nama_kit?: string }
export type DOData = {
  no_do: string
  date: string
  shift: string
  line: string
  items: DOItem[]
}

export function PrintRoot({ doData, qrUrl }: { doData: DOData | null; qrUrl: string | null }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted || !doData) return null

  return createPortal(
    <div id="print-root" style={{ fontFamily: 'Arial, sans-serif', fontSize: 12, lineHeight: 1.4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
                    borderBottom: '1.5px solid #000', paddingBottom: 6, marginBottom: 8 }}>
        <div style={{ flex: 1, paddingRight: 4 }}>
          <div style={{ fontWeight: 'bold', fontSize: 13, wordBreak: 'break-all' }}>{doData.no_do}</div>
          <div style={{ fontSize: 11 }}>Tgl: {doData.date}</div>
          <div style={{ fontSize: 11 }}>Shift: {doData.shift}</div>
          <div style={{ fontSize: 11 }}>Line: {doData.line}</div>
        </div>

        {/* ===== GANTI BAGIAN INI DENGAN DESAIN QR KAMU ===== */}
        {qrUrl && <img className="qr" src={qrUrl} width={140} height={140} alt="QR" />}
        {/* ================================================== */}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10 }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #000', textAlign: 'left' }}>
            <th style={{ padding: '3px 0', fontSize: 12 }}>Part Number</th>
            <th style={{ padding: '3px 0', fontSize: 12, textAlign: 'right' }}>Qty</th>
          </tr>
        </thead>
        <tbody>
          {doData.items.map((it, i) => (
            <tr key={i} style={{ borderBottom: '1px dashed #ccc' }}>
              <td style={{ padding: '5px 0', fontSize: 13 }}>{it.part_number}</td>
              <td style={{ padding: '5px 0', fontSize: 13, textAlign: 'right', fontWeight: 'bold' }}>{it.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ textAlign: 'center', fontSize: 9, marginTop: 10,
                    borderTop: '1px dashed #000', paddingTop: 4 }}>
        * Delivery Order System *
      </div>
    </div>,
    document.body
  )
}
```

---

## 4. Hook print (`hooks/useThermalPrint.ts`)

Perbaikan dari kode lama:
- Tunggu QR benar-benar selesai di-load (`img.decode()`), bukan `setTimeout` tebakan.
- Tunggu React commit DOM (2x `requestAnimationFrame`) sebelum `print()`.
- Pakai `afterprint`, dan **tidak** mengubah status DO otomatis. Status diubah setelah operator konfirmasi.

```ts
'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { DOData } from '@/components/PrintRoot'

export function useThermalPrint(onAfterPrint: (doData: DOData) => void) {
  const [job, setJob] = useState<{ doData: DOData; qrUrl: string } | null>(null)
  const jobRef = useRef(job)
  jobRef.current = job

  // afterprint: dipanggil saat dialog print ditutup (Print ATAU Cancel)
  useEffect(() => {
    const handler = () => {
      const current = jobRef.current
      if (!current) return
      setJob(null)
      onAfterPrint(current.doData)   // di sini tampilkan konfirmasi "Struk tercetak?" lalu update Supabase
    }
    window.addEventListener('afterprint', handler)
    return () => window.removeEventListener('afterprint', handler)
  }, [onAfterPrint])

  const print = useCallback(async (doData: DOData) => {
    // Format QR sama dengan sistem lama: 7,NO_DO,PART1,QTY1,PART2,QTY2,...
    const qrString = '7,' + doData.no_do + ',' +
      doData.items.map(i => `${i.part_number},${i.qty}`).join(',')

    const qrUrl = await QRCode.toDataURL(qrString, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 280,   // di-render 2x lalu ditampilkan 140px = lebih tajam
    })

    // 1) pastikan gambar QR sudah ter-decode
    const img = new Image()
    img.src = qrUrl
    await img.decode()

    // 2) render print root
    setJob({ doData, qrUrl })

    // 3) tunggu React commit + browser paint
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))

    window.print()
  }, [])

  return { print, job }
}
```

Pemakaian di halaman:

```tsx
'use client'
const { print, job } = useThermalPrint(async (doData) => {
  const ok = await confirmPrinted(doData.no_do)   // SweetAlert / dialog: "Struk tercetak dengan benar?"
  if (ok) await supabase.from('do_data').update({ status: 'SUBMITTED' }).eq('no_do', doData.no_do)
})

// ...
<button onClick={() => print(card)}>Print</button>
<PrintRoot doData={job?.doData ?? null} qrUrl={job?.qrUrl ?? null} />
```

---

## 5. Halaman uji terisolasi (`app/print-test/page.tsx`)

Uji cetak dengan data dummy **sebelum** menyambungkan Supabase. Kalau ini gagal, masalahnya di print pipeline, bukan data.

```tsx
'use client'
import { PrintRoot } from '@/components/PrintRoot'
import { useThermalPrint } from '@/hooks/useThermalPrint'

const dummy = {
  no_do: '01122026-0001', date: '01/12/2026', shift: '1', line: 'L1',
  items: [
    { part_number: 'ABC-001', qty: 10 },
    { part_number: 'ABC-002', qty: 25 },
    { part_number: 'ABC-003', qty: 5 },
  ],
}

export default function PrintTest() {
  const { print, job } = useThermalPrint((d) => console.log('afterprint', d.no_do))
  return (
    <div className="p-6">
      <button className="px-4 py-2 bg-blue-600 text-white rounded" onClick={() => print(dummy)}>
        Test Print
      </button>
      <PrintRoot doData={job?.doData ?? null} qrUrl={job?.qrUrl ?? null} />
    </div>
  )
}
```

---

## 6. Troubleshooting berurutan

Lakukan **berurutan**, berhenti di langkah pertama yang gagal.

1. **Klik Test Print -> apakah dialog print muncul?**
   - Tidak muncul: `print()` tidak terpanggil. Cek console error (biasanya `img.decode()` gagal atau import `qrcode` salah).
2. **Di dialog, apakah preview menampilkan struk + QR?**
   - Kosong / berisi UI web: layer 1 (CSS/DOM). Cek `#print-root` benar-benar anak langsung `<body>` lewat DevTools (Elements). Cek tidak ada `display:none` dari parent.
   - Struk ada tapi QR kosong: layer 2 (timing). Pastikan QR URL sudah ada sebelum `setJob`.
3. **Preview benar, apakah printer yang dipilih = Epson thermal?** Jangan "Save as PDF" / printer lain.
4. **Preview benar, printer benar, tapi hasil blank / terpotong / skala kecil:** layer 3.
   - Printer Preferences -> paper size: **Roll Paper 80mm** (bukan A4/Letter)
   - Dialog Chrome -> More settings: Margins = **None**, Scale = **Default/100**, Headers and footers = **off**
   - Kalau QR buram/tidak terbaca scanner: jangan di-scale; jangan pakai "Fit to page"
5. **Hasil cetak benar di laptop lama tapi tidak di mesin lain:** driver Epson belum terpasang di mesin itu. Vercel tidak ada hubungannya; printer harus terpasang di komputer yang membuka web.

---

## 7. Catatan teknis yang sering dilewatkan

- **Kepadatan QR.** Format `7,NO_DO,PART,QTY,...` membesar linear dengan jumlah item. DO dengan banyak item menghasilkan QR sangat padat; thermal 203 dpi dengan lebar QR ~40 mm bisa gagal discan. Uji scan dengan DO terbesar yang realistis. Kalau gagal: naikkan ukuran QR, turunkan error correction ke `L`, atau pecah jadi beberapa QR.
- **Status DO.** `afterprint` juga terpanggil saat user menekan Cancel. Karena itu konfirmasi manual sebelum `SUBMITTED` wajib; jangan otomatis.
- **Tanpa dialog print.** Hanya bisa lewat setting mesin (Chrome `--kiosk-printing` + Epson sebagai default printer). Tidak bisa dikontrol dari kode.
- **Penomoran DO.** Jangan generate sequence `DDMMYYYY-000X` di client. Pakai fungsi/sequence Postgres di Supabase supaya aman dari duplikat saat dua orang generate bersamaan.
- **Desain QR kustom.** Kalau desainmu memakai SVG/canvas, pastikan ter-render sebagai elemen statis (`<img>` atau `<svg>` inline) sebelum `print()`. `<canvas>` yang digambar belakangan sering kosong di preview.