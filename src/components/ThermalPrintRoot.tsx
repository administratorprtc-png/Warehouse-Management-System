import { createPortal } from 'react-dom'
import { ThermalLabel80 } from './PrintableThermalLabel'

export interface ThermalPrintItem {
  item_name: string
  qty: number
  unique_id: string
  md_label: string | null
  description?: string | null
  fromLoc?: string | null
  toLoc?: string | null
  expired: boolean
}

export interface ThermalPrintJob {
  locatorCode: string
  headerLabel: string
  labelSize?: '58x40' | '80x80' | '80-roll'
  items: ThermalPrintItem[]
  qrUrls: string[]
  qrSvgs?: string[]
}

/**
 * Thermal label receipt portaled directly into <body>.
 * It must be a direct child of body so the `#root { display: none }` rule during
 * printing does not hide it as well (see index.css).
 */
export function ThermalPrintRoot({ job }: { job: ThermalPrintJob | null }) {
  if (typeof document === 'undefined' || !job) return null

  if (job.labelSize === '80-roll') {
    return createPortal(
      <div
        id="print-root"
        className="print-labels-root"
        data-print-size="80-roll"
        style={{ width: '80mm', margin: 0, padding: 0 }}
      >
        {job.items.map((item, index) => (
          <ThermalLabel80
            key={`${item.unique_id}-${index}`}
            label={{
              uniqueCode: item.unique_id,
              payload: '',
              part: item.item_name,
              qty: item.qty,
              description: item.description ?? null,
              monthLabel: item.md_label ?? null,
              fromLoc: item.fromLoc ?? null,
              toLoc: item.toLoc ?? null,
            }}
            qrSvgMarkup={job.qrSvgs?.[index]}
          />
        ))}
      </div>,
      document.body
    )
  }

  return createPortal(
    <div id="print-root" className="print-labels-root">
      {job.items.map((item, index) => (
        <div
          key={`${item.unique_id}-${index}`}
          className={`thermal-label bg-white text-black ${item.expired ? 'thermal-expired-label' : ''
            }`}
          style={{
            width: '58mm',
            height: '40mm',
            padding: '2mm',
            boxSizing: 'border-box',
            fontFamily: 'Arial, sans-serif',
            color: '#000',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              borderBottom: '1px solid #000',
              paddingBottom: '1mm',
              marginBottom: '1.5mm',
              fontSize: '2.4mm',
              fontWeight: 'bold',
            }}
          >
            <span>{job.headerLabel}</span>
            <span>{job.locatorCode}</span>
          </div>

          <div style={{ display: 'flex', gap: '2mm', height: '28mm' }}>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '4.6mm',
                    fontWeight: 'bold',
                    lineHeight: 1.05,
                    wordBreak: 'break-word',
                  }}
                >
                  {item.item_name}
                </div>
                <div
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '2.2mm',
                    marginTop: '1mm',
                    wordBreak: 'break-all',
                  }}
                >
                  {item.unique_id}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '3.4mm', fontWeight: 'bold' }}>
                  {item.qty.toLocaleString('en-US')} pcs
                </div>
                {item.md_label && (
                  <div style={{ fontSize: '2.4mm' }}>MD: {item.md_label}</div>
                )}
                <div style={{ fontSize: '2mm', fontWeight: 'bold' }}>
                  PRINTEC to MATTEL
                </div>
              </div>
            </div>

            <div
              style={{
                flexShrink: 0,
                width: '22mm',
                height: '22mm',
                alignSelf: 'center',
              }}
            >
              <img
                className="qr"
                src={job.qrUrls[index]}
                alt="QR"
                width={176}
                height={176}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  imageRendering: 'pixelated',
                }}
              />
            </div>
          </div>

          {item.expired && (
            <div
              style={{
                marginTop: '1mm',
                border: '1px solid #000',
                padding: '0.5mm 1mm',
                fontSize: '2.2mm',
                fontWeight: 'bold',
                textAlign: 'center',
              }}
            >
              EXPIRED
            </div>
          )}
        </div>
      ))}
    </div>,
    document.body
  )
}
