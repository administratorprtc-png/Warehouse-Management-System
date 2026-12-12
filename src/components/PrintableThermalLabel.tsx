import { createPortal } from 'react-dom'
import { CrispQRCode } from './CrispQRCode'
import type { LabelForPrint } from '../lib/printAgent'

interface ThermalLabel78x78Props {
  label: LabelForPrint
  qrImageSrc?: string
  isPreview?: boolean
}

export function ThermalLabel78x78({
  label,
  qrImageSrc,
  isPreview = false,
}: ThermalLabel78x78Props) {
  const fromLoc = label.fromLoc?.trim() || 'PRINTEC'
  const toLoc = label.toLoc?.trim() || 'MATTEL'
  const deliveryText = `${fromLoc} to ${toLoc}`

  return (
    <div
      className="thermal-label bg-white text-black"
      style={{
        width: '78mm',
        height: '78mm',
        paddingTop: '21mm',
        paddingRight: '2.2mm',
        paddingBottom: '0.8mm',
        paddingLeft: '2.2mm',
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: 'Arial, Helvetica, sans-serif',
        border: isPreview ? '1px solid #cbd5e1' : undefined,
        boxShadow: isPreview ? '0 1px 2px rgba(15, 23, 42, 0.08)' : undefined,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          boxSizing: 'border-box',
          border: '0.35mm solid #000000',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          backgroundColor: '#ffffff',
        }}
      >
        <div
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            paddingTop: '2.4mm',
            paddingRight: '6.2mm',
            paddingBottom: '1.6mm',
            paddingLeft: '2.2mm',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: '15pt',
                fontWeight: 700,
                lineHeight: 1.1,
                letterSpacing: '0.01em',
                maxWidth: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {label.part}
            </div>
            <div
              style={{
                fontSize: '8.5pt',
                fontWeight: 400,
                lineHeight: 1.15,
                marginTop: '1.6mm',
                minHeight: '3mm',
                maxWidth: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {label.description ?? ''}
            </div>
            <div
              style={{
                fontSize: '8pt',
                fontWeight: 400,
                lineHeight: 1.1,
                marginTop: '0.8mm',
              }}
            >
              0
            </div>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              alignItems: 'stretch',
              justifyContent: 'space-between',
              marginTop: '1.5mm',
            }}
          >
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                paddingTop: '1.5mm',
                paddingBottom: '0.2mm',
              }}
            >
              <div style={{ width: '26mm', marginLeft: '4mm', textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: '9.5pt',
                    fontWeight: 400,
                    lineHeight: 1.15,
                    minHeight: '3.4mm',
                  }}
                >
                  {label.monthLabel ?? ''}
                </div>
                <div
                  style={{
                    fontSize: '8.5pt',
                    fontWeight: 400,
                    lineHeight: 1.15,
                    marginTop: '1.4mm',
                  }}
                >
                  1 | 2 | 3
                </div>
              </div>

              <div
                style={{
                  fontSize: '8pt',
                  fontWeight: 400,
                  lineHeight: 1.1,
                  marginLeft: '9.5mm',
                }}
              >
                0
              </div>
            </div>

            <div
              style={{
                flexShrink: 0,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'flex-end',
                paddingRight: '1.8mm',
              }}
            >
              <div style={{ width: '21.8mm', height: '21.8mm' }}>
                {qrImageSrc ? (
                  <img
                    className="qr"
                    src={qrImageSrc}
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
                ) : (
                  <CrispQRCode payload={label.payload} margin={1} className="h-full w-full" />
                )}
              </div>
            </div>
          </div>

          <div
            style={{
              position: 'absolute',
              right: '1.1mm',
              bottom: '1.4mm',
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              fontSize: '9.5pt',
              fontWeight: 700,
              lineHeight: 1,
              whiteSpace: 'nowrap',
              letterSpacing: '0.01em',
            }}
          >
            {label.uniqueCode}
          </div>
        </div>

        <div
          style={{
            height: '6mm',
            flexShrink: 0,
            backgroundColor: '#000000',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: '2.2mm',
            paddingRight: '8.5mm',
            boxSizing: 'border-box',
          }}
        >
          <span
            style={{
              fontSize: '11pt',
              fontWeight: 600,
              lineHeight: 1,
              whiteSpace: 'nowrap',
            }}
          >
            {deliveryText}
          </span>
          <span
            style={{
              fontSize: '13.5pt',
              fontWeight: 600,
              lineHeight: 1,
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {label.qty}
          </span>
        </div>
      </div>
    </div>
  )
}

export function PrintableThermalLabel({ label }: { label: LabelForPrint }) {
  return <ThermalLabel78x78 label={label} isPreview />
}

export function ThermalPrintSheet({ labels }: { labels: LabelForPrint[] }) {
  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="print-labels-root" data-print-size="78x78">
      {labels.map((label) => (
        <ThermalLabel78x78 key={label.uniqueCode} label={label} />
      ))}
    </div>,
    document.body
  )
}
