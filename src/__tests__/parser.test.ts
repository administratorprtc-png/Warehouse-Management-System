import { describe, it, expect } from 'vitest'
import {
  parseScan,
  parseScanLegacy,
  formatScan,
  normaliseLocatorCode,
} from '../lib/parser'

// ─── parseScan ────────────────────────────────────────────────────────────────

describe('parseScan', () => {
  it('parses a canonical PART.QTY scan string', () => {
    const result = parseScan('JRY61-MA10.500')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toEqual({
      item_name: 'JRY61-MA10',
      qty: 500,
      parse_version: 'canonical',
    })
  })

  it('parses a canonical single-part scan string with default qty 1', () => {
    const result = parseScan('JRY61-MA10')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toEqual({
      item_name: 'JRY61-MA10',
      qty: 1,
      parse_version: 'canonical',
    })
  })

  it('still accepts legacy PART.QTY.UNIQUE format', () => {
    const result = parseScan('JRY61-MA10.500.NER-WH26102300280084')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toEqual({
      item_name: 'JRY61-MA10',
      qty: 500,
      unique_id: 'NER-WH26102300280084',
      parse_version: 'legacy',
    })
  })

  it('strips trailing newline from hardware scanner', () => {
    const result = parseScan('JRY61-MA10.500\n')
    expect(result.ok).toBe(true)
  })

  it('strips trailing CR+LF from hardware scanner', () => {
    const result = parseScan('JRY61-MA10.500\r\n')
    expect(result.ok).toBe(true)
  })

  it('strips leading/trailing whitespace', () => {
    const result = parseScan('  JRY61-MA10.500  ')
    expect(result.ok).toBe(true)
  })

  it('returns format error for empty string', () => {
    const result = parseScan('')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
    expect(result.error.message).toMatch(/empty/i)
  })

  it('returns format error for whitespace-only string', () => {
    const result = parseScan('   ')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('rejects multi-item payloads separated by comma or semicolon', () => {
    const comma = parseScan('PART-A.10,PART-B.20')
    expect(comma.ok).toBe(false)
    if (!comma.ok) {
      expect(comma.error.message).toContain('Multiple items in one QR code are not allowed')
    }

    const semi = parseScan('PART-A;PART-B')
    expect(semi.ok).toBe(false)
  })

  it('returns format error for missing qty segment when dotted', () => {
    const result = parseScan('ITEMONLY.UNIQUEID')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('returns format error for non-numeric qty', () => {
    const result = parseScan('ITEM-NAME.ABC.UNIQUE-ID')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('rejects qty = 0 with qty error', () => {
    const result = parseScan('ITEM-NAME.0.UNIQUE-ID')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('qty')
    expect(result.error.message).toContain('Invalid quantity')
  })

  it('round-trips canonical payload through formatScan', () => {
    const raw = 'JRY61-MA10.500'
    const result = parseScan(raw)
    if (!result.ok) throw new Error('expected ok')
    expect(formatScan(result.value)).toBe(raw)
  })
})

// ─── parseScanLegacy ──────────────────────────────────────────────────────────

describe('parseScanLegacy', () => {
  it('handles item_name that contains dots', () => {
    const result = parseScanLegacy('ITEM.WITH.DOTS.123.SOME-UNIQUE-ID')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.item_name).toBe('ITEM.WITH.DOTS')
    expect(result.value.qty).toBe(123)
    expect(result.value.unique_id).toBe('SOME-UNIQUE-ID')
    expect(result.value.parse_version).toBe('legacy')
  })
})

// ─── normaliseLocatorCode ─────────────────────────────────────────────────────

describe('normaliseLocatorCode', () => {
  it('uppercases and trims', () => {
    expect(normaliseLocatorCode('  lok-d1-l1  ').code).toBe('LOK-D1-L1')
  })

  it('no warning for LOK- prefix', () => {
    expect(normaliseLocatorCode('LOK-D1-L1').warning).toBeUndefined()
  })

  it('no warning for dashed locator code', () => {
    const { warning } = normaliseLocatorCode('SHELF-A')
    expect(warning).toBeUndefined()
  })

  it('warns for a simple word with no dash', () => {
    const { warning } = normaliseLocatorCode('ABC')
    expect(warning).toBeDefined()
  })

  it('handles empty string gracefully', () => {
    const { code, warning } = normaliseLocatorCode('')
    expect(code).toBe('')
    expect(warning).toBeUndefined()
  })
})
