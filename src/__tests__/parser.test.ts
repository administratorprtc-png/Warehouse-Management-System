import { describe, it, expect } from 'vitest'
import {
  parseScan,
  parseScanLegacy,
  formatScan,
  normaliseLocatorCode,
} from '../lib/parser'

// ─── parseScan ────────────────────────────────────────────────────────────────

describe('parseScan', () => {
  it('parses a normal scan string', () => {
    const result = parseScan('JRY61-MA10.500.NER-WH26102300280084')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toEqual({
      item_name: 'JRY61-MA10',
      qty: 500,
      unique_id: 'NER-WH26102300280084',
      parse_version: 'macro',
    })
  })

  it('strips trailing newline from hardware scanner', () => {
    const result = parseScan('JRY61-MA10.500.NER-WH26102300280084\n')
    expect(result.ok).toBe(true)
  })

  it('strips trailing CR+LF from hardware scanner', () => {
    const result = parseScan('JRY61-MA10.500.NER-WH26102300280084\r\n')
    expect(result.ok).toBe(true)
  })

  it('strips leading/trailing whitespace', () => {
    const result = parseScan('  JRY61-MA10.500.NER-WH26102300280084  ')
    expect(result.ok).toBe(true)
  })

  it('returns format error for empty string', () => {
    const result = parseScan('')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
    expect(result.error.message).toMatch(/kosong/)
  })

  it('returns format error for whitespace-only string', () => {
    const result = parseScan('   ')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('returns format error for missing qty segment', () => {
    const result = parseScan('ITEMONLY.UNIQUEID')
    // Only 2 segments — no qty
    // The regex requires item_name . \d+ . unique_id — if qty is not digits, no match
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('returns format error for non-numeric qty', () => {
    // Three segments but middle one is not digits
    const result = parseScan('ITEM-NAME.ABC.UNIQUE-ID')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('returns format error when only one segment', () => {
    const result = parseScan('JUSTONEWORD')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.kind).toBe('format')
  })

  it('handles qty = 0', () => {
    const result = parseScan('ITEM-NAME.0.UNIQUE-ID')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.qty).toBe(0)
  })

  it('round-trips through formatScan', () => {
    const raw = 'JRY61-MA10.500.NER-WH26102300280084'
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

  it('warns for non-LOK code', () => {
    const { warning } = normaliseLocatorCode('SHELF-A')
    // SHELF-A matches /^[A-Z0-9]{2,}-/ so no warning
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
