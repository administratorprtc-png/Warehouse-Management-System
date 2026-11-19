import { useEffect, useRef } from 'react'
import JsBarcode from 'jsbarcode'

interface LinearBarcodeProps {
  value: string
}

export function LinearBarcode({ value }: LinearBarcodeProps) {
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    svg.replaceChildren()
    JsBarcode(svg, value, {
      format: 'CODE128',
      width: 2,
      height: 80,
      displayValue: true,
      font: 'monospace',
      fontSize: 14,
      textMargin: 8,
      lineColor: '#000000',
      background: '#FFFFFF',
      margin: 10,
    })
    svg.setAttribute('shape-rendering', 'crispEdges')
  }, [value])

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Barcode lokator ${value}`}
      className="block max-w-full"
      style={{
        background: '#FFFFFF',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    />
  )
}
