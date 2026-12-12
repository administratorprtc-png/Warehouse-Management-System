import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface Props {
  payload: string
  className?: string
  margin?: number
}

export async function generateCrispQrSvg(payload: string, margin = 4): Promise<string> {
  const svg = await QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  })
  let cleanSvg = svg
  if (!cleanSvg.includes('shape-rendering="crispEdges"')) {
    cleanSvg = cleanSvg.replace('<svg ', '<svg shape-rendering="crispEdges" ')
  }
  cleanSvg = cleanSvg.replace(/width="[^"]*"/, 'width="100%"')
  cleanSvg = cleanSvg.replace(/height="[^"]*"/, 'height="100%"')
  return cleanSvg
}

/**
 * Renders a crisp vector SVG QR code.
 * - Pure vector with shape-rendering="crispEdges"
 * - Black modules (#000000) on pure white (#FFFFFF)
 * - Configurable quiet zone (defaults to 4-module margin)
 * - Error correction level M (optimal density for screen scanning)
 * - No CSS blur, no bitmap scaling artifacts
 */
export function CrispQRCode({ payload, className = '', margin = 4 }: Props) {
  const [svgMarkup, setSvgMarkup] = useState<string>('')

  useEffect(() => {
    let isCurrent = true
    generateCrispQrSvg(payload, margin)
      .then((cleanSvg) => {
        if (!isCurrent) return
        setSvgMarkup(cleanSvg)
      })
      .catch((err) => {
        console.error('Failed to generate SVG QR:', err)
      })

    return () => {
      isCurrent = false
    }
  }, [payload, margin])

  if (!svgMarkup) {
    return (
      <div
        className={`flex items-center justify-center bg-white aspect-square ${className}`}
      >
        <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
          progress_activity
        </span>
      </div>
    )
  }

  return (
    <div
      className={`bg-white select-none pointer-events-none [&>svg]:w-full [&>svg]:h-full [&>svg]:block ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
    />
  )
}
