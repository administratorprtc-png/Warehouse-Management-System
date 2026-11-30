import { createPortal } from 'react-dom'
import { CrispQRCode } from './CrispQRCode'
import type { LabelForPrint } from '../lib/printAgent'

export function PrintableThermalLabel({ label }: { label: LabelForPrint }) {
  return (
    <div
      className="thermal-label flex bg-white text-black"
      style={{
        width: '58mm',
        height: '40mm',
        padding: '2mm',
        border: '1px solid #111',
        boxSizing: 'border-box',
        fontFamily: 'Arial, sans-serif',
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col justify-between pr-2">
        <div>
          <div className="text-[2mm] font-bold uppercase tracking-wide">No DSA</div>
          <div className="truncate text-[5mm] font-bold leading-none">{label.part}</div>
          <div className="truncate text-[2.6mm]">{label.description ?? ''}</div>
          <div className="mt-1 text-[3.4mm] font-bold">{label.qty} pcs</div>
          <div className="text-[2.4mm]">{label.monthLabel ?? ''}</div>
          <div className="text-[2.4mm]">1 | 2 | 3</div>
          <div className="text-[2mm]">
            {label.fromLoc ?? 'PRINTEC'} to {label.toLoc ?? 'MATTEL'}
          </div>
        </div>
        <div>
          <div className="truncate font-mono text-[2mm]">{label.uniqueCode}</div>
          <div className="text-[2mm] font-bold">PRINTEC to MATTEL</div>
        </div>
      </div>
      <div className="shrink-0" style={{ width: '19mm', height: '19mm' }}>
        <CrispQRCode payload={label.payload} className="h-full w-full" />
      </div>
    </div>
  )
}

export function ThermalPrintSheet({ labels }: { labels: LabelForPrint[] }) {
  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="print-labels-root">
      {labels.map((label) => (
        <PrintableThermalLabel key={label.uniqueCode} label={label} />
      ))}
    </div>,
    document.body
  )
}
