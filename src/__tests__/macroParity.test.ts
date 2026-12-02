import { describe, expect, it } from 'vitest'
import {
  formatScan,
  parseDirective,
  parseScan,
  parseScanLegacy,
  type ScanDirective,
} from '../lib/parser'

type DirectiveCase = [
  raw: string,
  kind: ScanDirective['kind'],
  locator: string | undefined
]

const directiveCases: DirectiveCase[] = [
  ['#A-01-02', 'locator', 'A-01-02'],
  ['A-01-02', 'locator', 'A-01-02'],
  ['#OUT.', 'locator', 'OUT'],
  ['N-OUT', 'locator', 'OUT'],
  ['OUT PREPARE', 'locator', 'OUT PREPARE'],
  ['OUT-PREPARE', 'locator', 'OUT PREPARE'],
  ['OUT_PREPARE', 'locator', 'OUT PREPARE'],
  ['out prepare', 'locator', 'OUT PREPARE'],
  ['NA->OUT', 'locator', 'OUT'],
  ['NA -> OUT', 'locator', 'OUT'],
]

describe('parseDirective locator and item classification', () => {
  it.each(directiveCases)('classifies %s', (raw, kind, locator) => {
    const directive = parseDirective(raw)
    expect(directive.kind).toBe(kind)
    expect(directive.locator).toBe(locator)
    expect(directive.raw).toBe(raw)
  })

  it('rejects KURASAN-IN and RETURN commands by leaving item undefined', () => {
    for (const cmd of ['KURASAN-IN', 'RETURN']) {
      const directive = parseDirective(cmd)
      expect(directive.kind).toBe('item')
      expect(directive.item).toBeUndefined()
    }
  })

  it('keeps a canonical PART.QTY ticket as an item directive', () => {
    const directive = parseDirective('BCP36-9991.100')
    expect(directive.kind).toBe('item')
    expect(directive.item).toMatchObject({
      item_name: 'BCP36-9991',
      qty: 100,
      parse_version: 'canonical',
    })
  })

  it('keeps a legacy dotted ticket as an item directive', () => {
    const directive = parseDirective('BCP36-9991.100.180417.0001')
    expect(directive.kind).toBe('item')
    expect(directive.item).toMatchObject({
      item_name: 'BCP36-9991',
      qty: 100,
      unique_id: '180417.0001',
      parse_version: 'legacy',
    })
  })

  it('returns an item directive without payload for an unparseable scan', () => {
    const directive = parseDirective('ITEM.ABC.UNIQUE-ID')
    expect(directive.kind).toBe('item')
    expect(directive.item).toBeUndefined()
  })
})

describe('canonical and legacy ticket parsing', () => {
  const rawLegacy = 'BCP36-9991.100.180417.0001'

  it('uses Part.qty.Unique with a dotted Unique as legacy', () => {
    const result = parseScan(rawLegacy)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toEqual({
      item_name: 'BCP36-9991',
      qty: 100,
      unique_id: '180417.0001',
      parse_version: 'legacy',
    })
  })

  it('formats scanned payload as canonical PART.QTY', () => {
    const result = parseScan(rawLegacy)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(formatScan(result.value)).toBe('BCP36-9991.100')
  })
})

describe('legacy ticket parsing', () => {
  it('still returns ITEM.WITH.DOTS for ITEM.WITH.DOTS.123.X', () => {
    const result = parseScanLegacy('ITEM.WITH.DOTS.123.X')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.item_name).toBe('ITEM.WITH.DOTS')
    expect(result.value.qty).toBe(123)
    expect(result.value.unique_id).toBe('X')
    expect(result.value.parse_version).toBe('legacy')
  })
})
