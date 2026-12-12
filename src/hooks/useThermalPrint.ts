import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { generateCrispQrSvg } from '../components/CrispQRCode'
import { formatScan } from '../lib/parser'
import type { ThermalPrintJob } from '../components/ThermalPrintRoot'

export type ThermalLabelSize = '58x40' | '80x80' | '80-roll'

export interface ThermalPrintItemInput {
  item_name: string
  qty: number
  unique_id: string | null
  md_label?: string | null
  description?: string | null
  fromLoc?: string | null
  toLoc?: string | null
  expired?: boolean
  payload?: string
}

interface ThermalPrintInput {
  locatorCode: string
  headerLabel?: string
  labelSize?: ThermalLabelSize
  items: ThermalPrintItemInput[]
  perLabel?: boolean
}

const PAGE_STYLE_ID = 'thermal-page-size'
const AFTER_PRINT_TIMEOUT_MS = 8000

function applyPageSize(size: ThermalLabelSize) {
  if (typeof document === 'undefined') return
  document.getElementById(PAGE_STYLE_ID)?.remove()

  const pageSize =
    size === '80-roll' ? '80mm 297mm' : size === '80x80' ? '80mm 80mm' : '58mm 40mm'
  const style = document.createElement('style')
  style.id = PAGE_STYLE_ID
  style.textContent = `@media print { @page { size: ${pageSize}; margin: 0; } }`
  document.head.appendChild(style)
}

function clearPageSize() {
  if (typeof document === 'undefined') return
  document.getElementById(PAGE_STYLE_ID)?.remove()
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
 * Pure thermal printing logic via window.print() and the OS printer driver.
 * No print agent or local connection is required.
 *
 * Sequence (per docs/newQRcode.md):
 *  1. Render all QR codes to data URLs
 *  2. Wait for the QR images to finish decoding
 *  3. Render the print root into <body> (portal)
 *  4. Wait for the React commit and browser paint (2x requestAnimationFrame)
 *  5. Call window.print(), then clean up after `afterprint`
 *
 * When `perLabel` is enabled every label becomes its own print job. The printer
 * driver then feeds and cuts after each label instead of printing one continuous
 * strip, so N labels yield N separate cut pieces.
 */
export function useThermalPrint(onAfterPrint?: (job: ThermalPrintJob) => void) {
  const [job, setJob] = useState<ThermalPrintJob | null>(null)
  const jobRef = useRef(job)
  jobRef.current = job
  const afterPrintResolverRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const handler = () => {
      clearPageSize()
      const current = jobRef.current
      if (current) {
        setJob(null)
        onAfterPrint?.(current)
      }
      const resolve = afterPrintResolverRef.current
      afterPrintResolverRef.current = null
      resolve?.()
    }
    window.addEventListener('afterprint', handler)
    return () => {
      window.removeEventListener('afterprint', handler)
      clearPageSize()
    }
  }, [onAfterPrint])

  const waitForAfterPrint = useCallback(
    () =>
      new Promise<void>((resolve) => {
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          window.clearTimeout(timeoutId)
          if (afterPrintResolverRef.current === finish) afterPrintResolverRef.current = null
          resolve()
        }
        const timeoutId = window.setTimeout(finish, AFTER_PRINT_TIMEOUT_MS)
        afterPrintResolverRef.current = finish
      }),
    []
  )

  const print = useCallback(
    async ({
      locatorCode,
      headerLabel,
      labelSize = '58x40',
      items,
      perLabel = false,
    }: ThermalPrintInput): Promise<boolean> => {
      const printable = items.filter(
        (item): item is ThermalPrintItemInput & { unique_id: string } => Boolean(item.unique_id)
      )

      if (printable.length === 0) return false

      const isVectorRoll = labelSize === '80-roll'
      const qrWidth = labelSize === '80x80' ? 360 : 176
      const resolvePayload = (item: ThermalPrintItemInput) =>
        item.payload ??
        formatScan({
          item_name: item.item_name,
          qty: item.qty,
          parse_version: 'canonical',
        })

      const qrSvgs = isVectorRoll
        ? await Promise.all(printable.map((item) => generateCrispQrSvg(resolvePayload(item), 1)))
        : undefined

      const qrUrls = isVectorRoll
        ? []
        : await Promise.all(
            printable.map((item) =>
              QRCode.toDataURL(resolvePayload(item), {
                errorCorrectionLevel: 'M',
                margin: 1,
                width: qrWidth,
                color: { dark: '#000000', light: '#FFFFFF' },
              })
            )
          )

      if (qrUrls.length > 0) {
        await Promise.all(qrUrls.map(decodeImage))
      }

      const toPrintItem = (item: ThermalPrintItemInput & { unique_id: string }) => ({
        item_name: item.item_name,
        qty: item.qty,
        unique_id: item.unique_id,
        md_label: item.md_label ?? null,
        description: item.description ?? null,
        fromLoc: item.fromLoc ?? null,
        toLoc: item.toLoc ?? null,
        expired: Boolean(item.expired),
      })

      const waitForPaint = () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        })

      if (perLabel) {
        for (let index = 0; index < printable.length; index += 1) {
          applyPageSize(labelSize)
          setJob({
            locatorCode,
            headerLabel: headerLabel ?? 'LOCATOR',
            labelSize,
            items: [toPrintItem(printable[index])],
            qrUrls: qrUrls[index] ? [qrUrls[index]] : [],
            qrSvgs: qrSvgs ? [qrSvgs[index]] : undefined,
          })

          await waitForPaint()
          const afterPrint = waitForAfterPrint()
          window.print()
          await afterPrint
        }
        return true
      }

      applyPageSize(labelSize)

      setJob({
        locatorCode,
        headerLabel: headerLabel ?? 'LOCATOR',
        labelSize,
        items: printable.map(toPrintItem),
        qrUrls,
        qrSvgs,
      })

      await waitForPaint()

      window.print()
      return true
    },
    [waitForAfterPrint]
  )

  return { print, job }
}
