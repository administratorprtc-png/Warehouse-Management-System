import { describe, it, expect } from 'vitest'
import { parseScan, formatScan } from '../lib/parser'

describe('QR code roundtrip format tests', () => {
  it('encodes and decodes canonical warehouse scan string with perfect roundtrip fidelity', () => {
    const original = 'JRY61-MA10.500.NER-WH26102300280084'
    const parsed = parseScan(original)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.value.item_name).toBe('JRY61-MA10')
    expect(parsed.value.qty).toBe(500)
    expect(parsed.value.unique_id).toBe('NER-WH26102300280084')

    // Generate QR payload using formatScan
    const qrPayload = formatScan(parsed.value)

    // Decodes back to identical original string
    expect(qrPayload).toBe(original)

    // And re-parsing the generated QR payload produces the exact same structure
    const roundtripParsed = parseScan(qrPayload)
    expect(roundtripParsed.ok).toBe(true)
    if (!roundtripParsed.ok) return
    expect(roundtripParsed.value).toEqual(parsed.value)
  })

  it('handles item names with periods and preserves exact dot structure', () => {
    const original = 'PCB.REV.3.2.100.BARCODE-SN-998811'
    const parsed = parseScan(original)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.value.item_name).toBe('PCB.REV.3.2')
    expect(parsed.value.qty).toBe(100)
    expect(parsed.value.unique_id).toBe('BARCODE-SN-998811')

    const qrPayload = formatScan(parsed.value)
    expect(qrPayload).toBe(original)
  })
})
