import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({
  supabase: {},
  isSupabaseConfigured: false,
}))

import {
  formatMdDate,
  getMdDate,
  getMdToken,
  isExpired,
  isManualItem,
  parseMmddDate,
  type MdItemLike,
} from '../lib/md'
import { formatExportTime, mapExportRow } from '../lib/api'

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

  it('does not treat scanned canonical items with null unique_id as manual', () => {
    expect(isManualItem(item({ unique_id: null, is_manual: false }))).toBe(false)
  })

  it('detects legacy missing unique_id when is_manual flag is omitted', () => {
    expect(
      isManualItem({ item_name: 'JJN62-4B10', unique_id: null, md_date: null })
    ).toBe(true)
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

describe('getMdToken', () => {
  it('extracts exact 4 trailing digits from item_name', () => {
    expect(getMdToken(item({ item_name: 'HXH20-4B12 1102' }))).toBe('1102')
  })

  it('extracts 4 digits when item_name is only 4 digits', () => {
    expect(getMdToken(item({ item_name: '1102' }))).toBe('1102')
  })

  it('treats fewer or more than 4 trailing digits as normal item names', () => {
    expect(getMdToken(item({ item_name: 'HXH20-4B12 110' }))).toBeNull()
    expect(getMdToken(item({ item_name: 'HXH20-4B12 11025' }))).toBeNull()
    expect(getMdToken(item({ item_name: 'HXH20-1102' }))).toBeNull()
  })

  it('falls back to MMDD from md_date for manual items', () => {
    expect(
      getMdToken(
        item({
          item_name: 'Label Polos',
          unique_id: null,
          is_manual: true,
          md_date: '2026-11-03',
        })
      )
    ).toBe('1103')
  })

  it('returns null when both trailing 4 digits and md_date are missing', () => {
    expect(
      getMdToken(
        item({
          item_name: 'Label Polos',
          unique_id: null,
          is_manual: true,
          md_date: null,
        })
      )
    ).toBeNull()
  })
})

describe('formatExportTime', () => {
  it('formats timestamps as hh:mm:ss AM/PM | dd-Mon-yy', () => {
    const sample = new Date(2026, 10, 16, 23, 16, 51)
    expect(formatExportTime(sample)).toBe('11:16:51 PM | 16-Nov-26')

    const morning = new Date(2026, 0, 5, 9, 4, 3)
    expect(formatExportTime(morning)).toBe('09:04:03 AM | 05-Jan-26')
  })
})

describe('mapExportRow', () => {
  const sampleDate = new Date(2026, 10, 16, 23, 16, 51).toISOString()

  it('maps all 10 columns in Excel order with Expired status and Notes', () => {
    const mapped = mapExportRow(
      {
        item_name: 'HXH20-4B12 1102',
        qty: 500,
        unique_id: 'NER-001',
        locators: { code: 'B2-01' },
        created_at: sampleDate,
        keterangan: 'Moved from A1-01 to B2-01',
        is_manual: false,
        md_date: '2026-11-02',
        user_nik: 'MG057',
        user_name: 'Dani',
      },
      today
    )

    expect(Object.keys(mapped)).toEqual([
      'Part',
      'Qty',
      'Unique',
      'Locator',
      'Time',
      'Notes',
      'MD',
      'Status',
      'NIK',
      'User Name',
    ])
    expect(mapped).toEqual({
      Part: 'HXH20-4B12 1102',
      Qty: 500,
      Unique: 'NER-001',
      Locator: 'B2-01',
      Time: '11:16:51 PM | 16-Nov-26',
      Notes: 'Moved from A1-01 to B2-01',
      MD: '1102',
      Status: 'Expired',
      NIK: 'MG057',
      'User Name': 'Dani',
    })
  })

  it('maps items without MD and manual items without MD as Active', () => {
    const emptyMd = mapExportRow(
      {
        item_name: 'JJN62-4B10',
        qty: 100,
        unique_id: 'NER-002',
        locators: { code: 'A1-01' },
        created_at: sampleDate,
        keterangan: null,
        is_manual: false,
        md_date: null,
        user_nik: 'ST01',
        user_name: 'Budi',
      },
      today
    )
    expect(emptyMd.MD).toBe('')
    expect(emptyMd.Status).toBe('Active')
    expect(emptyMd.Notes).toBe('')

    const manualNoMd = mapExportRow(
      {
        item_name: 'Manual Item No MD',
        qty: 25,
        unique_id: null,
        locators: { code: 'A1-02' },
        created_at: sampleDate,
        keterangan: 'OUT',
        is_manual: true,
        md_date: null,
        user_nik: 'ST01',
        user_name: 'Budi',
      },
      today
    )
    expect(manualNoMd.MD).toBe('')
    expect(manualNoMd.Status).toBe('Active')
    expect(manualNoMd.Notes).toBe('OUT')
  })
})
