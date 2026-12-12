import { createPortal } from 'react-dom'
import { CrispQRCode } from './CrispQRCode'
import type { LabelForPrint } from '../lib/printAgent'

interface ThermalLabel80Props {
  label: LabelForPrint
  qrSvgMarkup?: string
  isPreview?: boolean
}

/**
 * 80mm-wide thermal receipt label sized for 80x80mm cut output on 80mm roll printers
 * (such as EPSON TM-T88V whose hardware printable width is 72mm).
 */
export function ThermalLabel80({
  label,
  qrSvgMarkup,
  isPreview = false,
}: ThermalLabel80Props) {
  const fromLoc = label.fromLoc?.trim() || 'PRINTEC'
  const toLoc = label.toLoc?.trim() || 'MATTEL'
  const deliveryText = `${fromLoc} to ${toLoc}`

  return (
    <div
      className="thermal-label bg-white text-black"
      style={{
        width: '80mm',
        paddingTop: '3mm',
        paddingRight: '7mm',
        paddingBottom: '4mm',
        paddingLeft: '7mm',
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: '"Segoe UI", Calibri, Arial, Helvetica, sans-serif',
        border: isPreview ? '1px solid #cbd5e1' : undefined,
        boxShadow: isPreview ? '0 1px 2px rgba(15, 23, 42, 0.08)' : undefined,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '58mm',
          boxSizing: 'border-box',
          border: '0.45mm solid #000000',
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
            paddingTop: '3mm',
            paddingRight: '6.5mm',
            paddingBottom: '2mm',
            paddingLeft: '3.5mm',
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
                fontSize: '17pt',
                fontWeight: 700,
                lineHeight: 1.05,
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
                marginTop: '2.2mm',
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
                marginTop: '0.9mm',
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
                paddingTop: '1mm',
                paddingBottom: '0.2mm',
              }}
            >
              <div style={{ width: '23mm', marginLeft: '4.5mm', textAlign: 'center' }}>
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
                    marginTop: '1.3mm',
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
                  marginLeft: '9mm',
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
                paddingRight: '2.5mm',
              }}
            >
              <div style={{ width: '20.5mm', height: '20.5mm' }}>
                {qrSvgMarkup ? (
                  <div
                    className="h-full w-full bg-white [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: qrSvgMarkup }}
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
              right: '1.3mm',
              bottom: '1.8mm',
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              fontSize: '8pt',
              fontWeight: 600,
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
            height: '7.5mm',
            flexShrink: 0,
            backgroundColor: '#000000',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: '3mm',
            paddingRight: '7mm',
            boxSizing: 'border-box',
          }}
        >
          <span
            style={{
              fontSize: '10pt',
              fontWeight: 400,
              lineHeight: 1,
              whiteSpace: 'nowrap',
            }}
          >
            {deliveryText}
          </span>
          <span
            style={{
              fontSize: '13pt',
              fontWeight: 400,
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
  return <ThermalLabel80 label={label} isPreview />
}

export function ThermalPrintSheet({ labels }: { labels: LabelForPrint[] }) {
  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="print-labels-root" data-print-size="80-roll">
      {labels.map((label) => (
        <ThermalLabel80 key={label.uniqueCode} label={label} />
      ))}
    </div>,
    document.body
  )
}
