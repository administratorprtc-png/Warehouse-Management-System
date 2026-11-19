import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'

interface QrSvgProps {
  value: string
  className?: string
}

const QUIET_ZONE = 4

function measureModulePixels(moduleCount: number): number {
  if (typeof window === 'undefined') return moduleCount * 8
  const available = Math.min(window.innerWidth * 0.92, window.innerHeight * 0.9)
  const modulePixels = Math.max(1, Math.floor(available / moduleCount))
  return moduleCount * modulePixels
}

export function QrSvg({ value, className }: QrSvgProps) {
  const qr = useMemo(
    () => QRCode.create(value, { errorCorrectionLevel: 'M' }),
    [value]
  )

  const { moduleCount, darkPath } = useMemo(() => {
    const { modules } = qr
    const segments: string[] = []
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col) === 1) {
          segments.push(`M${col} ${row}h1v1h-1z`)
        }
      }
    }
    return {
      moduleCount: modules.size + QUIET_ZONE * 2,
      darkPath: segments.join(''),
    }
  }, [qr])

  const [pixelSize, setPixelSize] = useState(() => measureModulePixels(moduleCount))

  useEffect(() => {
    const handleResize = () => setPixelSize(measureModulePixels(moduleCount))
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [moduleCount])

  return (
    <svg
      className={className}
      width={pixelSize}
      height={pixelSize}
      viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${moduleCount} ${moduleCount}`}
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code"
      style={{ display: 'block', background: '#FFFFFF' }}
    >
      <rect
        x={-QUIET_ZONE}
        y={-QUIET_ZONE}
        width={moduleCount}
        height={moduleCount}
        fill="#FFFFFF"
        shapeRendering="crispEdges"
      />
      <path d={darkPath} fill="#000000" shapeRendering="crispEdges" />
    </svg>
  )
}
