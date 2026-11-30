import { describe, expect, it } from 'vitest'
import {
  buildLabelPayload,
  buildPrintPlan,
  formatExcelUnique,
  formatMonthLabel,
  normalizeStationCode,
  validatePrintItem,
} from '../lib/label'
import { parseScan } from '../lib/parser'

describe('Excel-format label unique', () => {
  it('matches the VBA formula for a fixed clock', () => {
    const date = new Date(2026, 10, 30, 15, 30, 45, 370)
    expect(formatExcelUnique('WORKSTATION-1', date)).toBe('ATION126113015304537')
  })

  it('normalises station codes to the rightmost six characters', () => {
    expect(normalizeStationCode('workstation-1')).toBe('ATION1')
    expect(normalizeStationCode('abc')).toBe('000ABC')
    expect(normalizeStationCode('---')).toBeNull()
  })

  it('advances hundredths when two labels land on the same clock', () => {
    const date = new Date(2026, 10, 30, 15, 30, 45, 370)
    const first = formatExcelUnique('ST0001', date)
    const second = formatExcelUnique('ST0001', date, first)
    expect(second).toBe('ST000126113015304538')
  })

  it('formats the label month', () => {
    expect(formatMonthLabel(new Date(2026, 10, 30))).toBe('Nov-26')
  })
})

describe('print plan', () => {
  it('creates one unique payload per copy', () => {
    const rows = buildPrintPlan(
      [
        { part: 'JNJ62-4B10', qty: 400, copies: 3, mode: 'Normal' },
        { part: 'JRY61-MA10', qty: 120, copies: 2, mode: 'Normal' },
      ],
      'ST0001',
      new Date(2026, 10, 30, 15, 30, 45, 370)
    )

    expect(rows).toHaveLength(5)
    expect(new Set(rows.map((row) => row.uniqueCode)).size).toBe(5)
    expect(rows.map((row) => row.copyIndex)).toEqual([1, 2, 3, 1, 2])
  })

  it('keeps Excel-format payloads compatible with the scanner parser', () => {
    const payload = buildLabelPayload({ part: 'JNJ62-4B10', qty: 400 }, 'ATION126113015304537')
    const parsed = parseScan(payload)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.item_name).toBe('JNJ62-4B10')
    expect(parsed.value.qty).toBe(400)
    expect(parsed.value.unique_id).toBe('ATION126113015304537')
  })
})

describe('print validation', () => {
  const master = [{ part: 'JNJ62-4B10' }]
  const base = { part: 'JNJ62-4B10', qty: 400, copies: 1, mode: 'Normal' as const }

  it('accepts a valid master item', () => {
    expect(validatePrintItem(base, master)).toBeNull()
  })

  it('rejects parts outside the master', () => {
    expect(validatePrintItem({ ...base, part: 'UNKNOWN' }, master)).toContain('parts_master')
  })

  it.each([
    [{ ...base, qty: 0 }, 'Qty'],
    [{ ...base, copies: 0 }, 'copy'],
    [{ ...base, mode: 'RE' as const }, 'Unique induk'],
  ])('rejects invalid print input', (item, expected) => {
    expect(validatePrintItem(item, master)).toContain(expected)
  })
})
