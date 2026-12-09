import { describe, expect, it } from 'vitest'
import { parseScan } from '../lib/parser'
import { createOutScanItem, outScanKey } from '../lib/outScan'

function parse(raw: string) {
  const result = parseScan(raw)
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

describe('outScanKey', () => {
  it('uses the unique code, uppercased', () => {
    expect(outScanKey('abc.5.uniq123', 'uniq123')).toBe('UNIQ123')
  })

  it('falls back to the raw scan when there is no unique', () => {
    expect(outScanKey('  abc.5 ', null)).toBe('ABC.5')
  })

  it('treats the same unique in different case as the same key', () => {
    expect(outScanKey('a', 'abcDEF')).toBe(outScanKey('b', 'ABCDEF'))
  })
})

describe('createOutScanItem', () => {
  it('builds a queue item from a legacy label with unique', () => {
    const item = createOutScanItem('ABC.5.UNIQ123', parse('ABC.5.UNIQ123'))

    expect(item).toMatchObject({
      key: 'UNIQ123',
      part: 'ABC',
      qty: 5,
      unique: 'UNIQ123',
      partCode: 'UNIQ123',
      parseVersion: 'legacy',
    })
  })

  it('builds a queue item from a canonical scan without unique', () => {
    const item = createOutScanItem('ABC.5', parse('ABC.5'))

    expect(item).toMatchObject({
      key: 'ABC.5',
      part: 'ABC',
      qty: 5,
      unique: null,
      partCode: 'ABC.5',
      parseVersion: 'canonical',
    })
  })
})
