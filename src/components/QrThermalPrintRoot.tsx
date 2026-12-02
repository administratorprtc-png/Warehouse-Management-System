import { createPortal } from 'react-dom'
import type { ThermalPrintJob } from './ThermalPrintRoot'

/**
 * 80x80mm thermal label sheet for the QR page.
 * Portaled directly into <body> so the `#root { display: none }` print rule
 * does not hide it (see index.css).
 */
export function QrThermalPrintRoot({ job }: { job: ThermalPrintJob | null }) {
  if (typeof document === 'undefined' || !job) return null

  return createPortal(
    <div
      id="print-root"
      className="print-labels-root"
      data-print-size="80x80"
      style={{ width: '80mm' }}
    >
      {job.items.map((item, index) => (
        <div
          key={`${item.unique_id}-${index}`}
          className={`thermal-label bg-white text-black ${item.expired ? 'thermal-expired-label' : ''
            }`}
          style={{
            width: '80mm',
            height: '80mm',
            padding: '3mm',
            boxSizing: 'border-box',
            fontFamily: 'Arial, sans-serif',
            color: '#000',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid #000',
              paddingBottom: '1.5mm',
              fontSize: '3mm',
              fontWeight: 'bold',
              flexShrink: 0,
            }}
          >
            <span>{job.headerLabel}</span>
            <span style={{ fontFamily: 'monospace' }}>{job.locatorCode}</span>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2mm',
              padding: '2mm 0',
            }}
          >
            <div style={{ width: '42mm', height: '42mm', flexShrink: 0 }}>
              <img
                className="qr"
                src={job.qrUrls[index]}
                alt="QR"
                width={360}
                height={360}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  imageRendering: 'pixelated',
                }}
              />
            </div>

            <div style={{ width: '100%', textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '4.8mm',
                  fontWeight: 'bold',
                  lineHeight: 1.05,
                  wordBreak: 'break-word',
                }}
              >
                {item.item_name}
              </div>
              <div style={{ fontSize: '4mm', fontWeight: 'bold', marginTop: '0.5mm' }}>
                {item.qty.toLocaleString('en-US')} pcs
              </div>
              <div
                style={{
                  fontFamily: 'monospace',
                  fontSize: '2.6mm',
                  marginTop: '0.5mm',
                  wordBreak: 'break-all',
                }}
              >
                {item.unique_id}
              </div>
              {item.md_label && (
                <div style={{ fontSize: '2.6mm' }}>MD: {item.md_label}</div>
              )}
            </div>
          </div>

          {item.expired && (
            <div
              style={{
                marginBottom: '1mm',
                border: '1px solid #000',
                padding: '0.5mm 1mm',
                fontSize: '2.4mm',
                fontWeight: 'bold',
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              EXPIRED
            </div>
          )}

          <div
            style={{
              borderTop: '1px dashed #000',
              paddingTop: '1mm',
              textAlign: 'center',
              fontSize: '2.4mm',
              fontWeight: 'bold',
              flexShrink: 0,
            }}
          >
            PRINTEC to MATTEL
          </div>
        </div>
      ))}
    </div>,
    document.body
  )
}
