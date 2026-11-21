import { describe, it, expect } from 'vitest'
import {
  formatMdDate,
  getMdDate,
  isExpired,
  isManualItem,
  parseMmddDate,
  type MdItemLike,
} from '../lib/md'

function item(overrides: Partial<MdItemLike> = {}): MdItemLike {
  return {
    item_name: 'JJN62-4B10',
    unique_id: 'NER-WH26102300280084',
    is_manual: false,
    md_date: null,
    ...overrides,
  }
}

const today = new Date(2026, 10, 21, 9, 0, 0)

describe('parseMmddDate', () => {
  it('parses a MMDD suffix with the given year', () => {
    const result = parseMmddDate('JJN62-4B10 1103', 2026)
    expect(result).toEqual(new Date(2026, 10, 3))
  })

  it('returns null when no MMDD suffix exists', () => {
    expect(parseMmddDate('JJN62-4B10', 2026)).toBeNull()
  })

  it('returns null for an invalid calendar date', () => {
    expect(parseMmddDate('ITEM 0230', 2026)).toBeNull()
  })
})

describe('getMdDate', () => {
  it('prefers an explicit md_date over the MMDD suffix', () => {
    const result = getMdDate(
      item({ item_name: 'ITEM 1103', md_date: '2026-12-25' }),
      today
    )
    expect(result).toEqual(new Date(2026, 11, 25))
  })

  it('falls back to the MMDD suffix when md_date is null', () => {
    expect(getMdDate(item({ item_name: 'ITEM 1103' }), today)).toEqual(
      new Date(2026, 10, 3)
    )
  })
})

describe('isExpired', () => {
  it('flags MD equal to today as expired', () => {
    expect(isExpired(item({ md_date: '2026-11-21' }), today)).toBe(true)
  })

  it('flags past MD as expired', () => {
    expect(isExpired(item({ md_date: '2026-11-20' }), today)).toBe(true)
  })

  it('keeps future MD safe', () => {
    expect(isExpired(item({ md_date: '2026-11-22' }), today)).toBe(false)
  })

  it('keeps items without any MD safe', () => {
    expect(isExpired(item(), today)).toBe(false)
  })

  it('uses MMDD from the item name for scanned items', () => {
    expect(isExpired(item({ item_name: 'JJN62-4B10 1103' }), today)).toBe(true)
  })
})

describe('isManualItem', () => {
  it('detects the explicit manual flag', () => {
    expect(isManualItem(item({ is_manual: true }))).toBe(true)
  })

  it('detects a missing unique_id', () => {
    expect(isManualItem(item({ unique_id: null }))).toBe(true)
  })

  it('still recognises legacy manual prefixes', () => {
    expect(isManualItem(item({ unique_id: 'MANUAL-123' }))).toBe(true)
    expect(isManualItem(item({ unique_id: '-VACUM-1' }))).toBe(true)
    expect(isManualItem(item({ item_name: 'ITEM manual' }))).toBe(true)
  })

  it('does not flag normal scanned items', () => {
    expect(isManualItem(item())).toBe(false)
  })
})

describe('formatMdDate', () => {
  it('formats with year by default', () => {
    expect(formatMdDate(new Date(2026, 0, 5))).toBe('05/01/2026')
  })

  it('can format without year', () => {
    expect(formatMdDate(new Date(2026, 0, 5), false)).toBe('05/01')
  })

  it('returns a dash for missing dates', () => {
    expect(formatMdDate(null)).toBe('-')
  })
})
