import { useEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

interface LinearBarcodeProps {
  value: string
  height?: number
  displayValue?: boolean
  margin?: number
  className?: string
}

export function LinearBarcode({
  value,
  height = 80,
  displayValue = true,
  margin = 10,
  className = 'block max-w-full',
}: LinearBarcodeProps) {
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    svg.replaceChildren()
    JsBarcode(svg, value, {
      format: 'CODE128',
      width: 2,
      height,
      displayValue,
      font: 'monospace',
      fontSize: 14,
      textMargin: 8,
      lineColor: '#000000',
      background: '#FFFFFF',
      margin,
    })
    svg.setAttribute('shape-rendering', 'crispEdges')
  }, [value, height, displayValue, margin])

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Locator barcode ${value}`}
      className={className}
      style={{
        background: '#FFFFFF',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    />
  )
}
