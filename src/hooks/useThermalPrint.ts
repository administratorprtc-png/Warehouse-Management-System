import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { formatScan } from '../lib/parser'
import type { ThermalPrintJob } from '../components/ThermalPrintRoot'

export interface ThermalPrintItemInput {
  item_name: string
  qty: number
  unique_id: string | null
  md_label?: string | null
  expired?: boolean
}

interface ThermalPrintInput {
  locatorCode: string
  items: ThermalPrintItemInput[]
}

function decodeImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = src
  })
}

/**
 * Logika cetak thermal murni lewat window.print() + driver printer di OS.
 * Tidak butuh print agent / koneksi lokal.
 *
 * Urutan (sesuai newQRcode.md):
 *  1. Render semua QR ke data URL
 *  2. Tunggu gambar QR benar-benar ter-decode
 *  3. Render print root ke <body> (portal)
 *  4. Tunggu React commit + browser paint (2x requestAnimationFrame)
 *  5. window.print(), lalu bersihkan setelah `afterprint`
 */
export function useThermalPrint(onAfterPrint?: (job: ThermalPrintJob) => void) {
  const [job, setJob] = useState<ThermalPrintJob | null>(null)
  const jobRef = useRef(job)
  jobRef.current = job

  useEffect(() => {
    const handler = () => {
      const current = jobRef.current
      if (!current) return
      setJob(null)
      onAfterPrint?.(current)
    }
    window.addEventListener('afterprint', handler)
    return () => window.removeEventListener('afterprint', handler)
  }, [onAfterPrint])

  const print = useCallback(async ({ locatorCode, items }: ThermalPrintInput): Promise<boolean> => {
    const printable = items
      .filter((item): item is ThermalPrintItemInput & { unique_id: string } => Boolean(item.unique_id))

    if (printable.length === 0) return false

    const qrUrls = await Promise.all(
      printable.map((item) =>
        QRCode.toDataURL(
          formatScan({ item_name: item.item_name, qty: item.qty, unique_id: item.unique_id }),
          {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 176,
            color: { dark: '#000000', light: '#FFFFFF' },
          }
        )
      )
    )

    await Promise.all(qrUrls.map(decodeImage))

    setJob({
      locatorCode,
      items: printable.map((item) => ({
        item_name: item.item_name,
        qty: item.qty,
        unique_id: item.unique_id,
        md_label: item.md_label ?? null,
        expired: Boolean(item.expired),
      })),
      qrUrls,
    })

    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })

    window.print()
    return true
  }, [])

  return { print, job }
}
