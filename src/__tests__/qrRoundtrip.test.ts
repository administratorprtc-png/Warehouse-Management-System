import { describe, it, expect } from 'vitest'
import { parseScan, formatScan } from '../lib/parser'

describe('QR code roundtrip format tests', () => {
  it('encodes and decodes canonical PART.QTY scan string with roundtrip fidelity', () => {
    const original = 'JRY61-MA10.500'
    const parsed = parseScan(original)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.value.item_name).toBe('JRY61-MA10')
    expect(parsed.value.qty).toBe(500)
    expect(parsed.value.parse_version).toBe('canonical')
    expect(parsed.value.unique_id).toBeUndefined()

    const qrPayload = formatScan(parsed.value)
    expect(qrPayload).toBe(original)

    const roundtripParsed = parseScan(qrPayload)
    expect(roundtripParsed.ok).toBe(true)
    if (!roundtripParsed.ok) return
    expect(roundtripParsed.value).toEqual(parsed.value)
  })

  it('encodes and decodes canonical single-part QR string without qty', () => {
    const original = 'JRY61-MA10'
    const parsed = parseScan(original)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.value.item_name).toBe('JRY61-MA10')
    expect(parsed.value.qty).toBe(1)
    expect(parsed.value.parse_version).toBe('canonical')
    expect(formatScan(parsed.value)).toBe(original)
  })

  it('handles item names with periods and preserves exact dot structure', () => {
    const original = 'PCB.REV.3.2.100'
    const parsed = parseScan(original)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    expect(parsed.value.item_name).toBe('PCB.REV.3.2')
    expect(parsed.value.qty).toBe(100)
    expect(parsed.value.parse_version).toBe('canonical')

    const qrPayload = formatScan(parsed.value)
    expect(qrPayload).toBe(original)
  })
})
