import { describe, expect, it } from 'vitest'
import {
  buildLabelPayload,
  buildPrintPlan,
  formatMonthLabel,
  generateLabelUnique,
  normalizeStationCode,
  validatePrintItem,
} from '../lib/label'
import { parseScan } from '../lib/parser'

describe('canonical label helpers', () => {
  it('normalises station codes to the rightmost six characters', () => {
    expect(normalizeStationCode('workstation-1')).toBe('ATION1')
    expect(normalizeStationCode('abc')).toBe('000ABC')
    expect(normalizeStationCode('---')).toBeNull()
  })

  it('formats the label month', () => {
    expect(formatMonthLabel(new Date(2026, 10, 30))).toBe('Nov-26')
  })
})

describe('print plan (1 printed label = 1 unique QR Code)', () => {
  it('generates a different uniqueCode and QR payload for every copy', () => {
    const rows = buildPrintPlan([
      { part: 'JNJ62-4B10', qty: 400, copies: 3, mode: 'Normal' },
      { part: 'JRY61-MA10', qty: 120, copies: 2, mode: 'RE' },
    ])

    expect(rows).toHaveLength(5)
    expect(new Set(rows.map((row) => row.uniqueCode)).size).toBe(5)
    expect(new Set(rows.map((row) => row.payload)).size).toBe(5)
    expect(rows.every((row) => row.payload === `${row.part}.${row.qty}.${row.uniqueCode}`)).toBe(
      true
    )
    expect(rows.map((row) => row.copyIndex)).toEqual([1, 2, 3, 1, 2])
  })

  it('never reuses a unique code passed in as already existing', () => {
    const existing = new Set([generateLabelUnique()])
    const rows = buildPrintPlan(
      [{ part: 'JNJ62-4B10', qty: 400, copies: 4, mode: 'Normal' }],
      existing
    )

    expect(rows.every((row) => !existing.has(row.uniqueCode))).toBe(true)
    expect(new Set(rows.map((row) => row.uniqueCode)).size).toBe(4)
  })

  it('generates unique codes that are alphanumeric with no dots or spaces', () => {
    const codes = new Set<string>()
    for (let index = 0; index < 250; index += 1) {
      const code = generateLabelUnique(codes)
      expect(code).toMatch(/^[A-Z0-9]{16}$/)
      codes.add(code)
    }
    expect(codes.size).toBe(250)
  })

  it('keeps PART.QTY.UNIQUE payloads compatible with the scanner parser', () => {
    const uniqueCode = generateLabelUnique()
    const payload = buildLabelPayload({ part: 'JNJ62-4B10', qty: 400 }, uniqueCode)
    const parsed = parseScan(payload)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.item_name).toBe('JNJ62-4B10')
    expect(parsed.value.qty).toBe(400)
    expect(parsed.value.parse_version).toBe('legacy')
    expect(parsed.value.unique_id).toBe(uniqueCode)
  })
})

describe('print validation', () => {
  const master = [{ part: 'JNJ62-4B10' }]
  const base = { part: 'JNJ62-4B10', qty: 400, copies: 1, mode: 'Normal' as const }

  it('accepts valid Normal and RE master items', () => {
    expect(validatePrintItem(base, master)).toBeNull()
    expect(validatePrintItem({ ...base, mode: 'RE' }, master)).toBeNull()
  })

  it('rejects parts outside the master', () => {
    expect(validatePrintItem({ ...base, part: 'UNKNOWN' }, master)).toContain('parts_master')
  })

  it.each([
    [{ ...base, qty: 0 }, 'Qty'],
    [{ ...base, copies: 0 }, 'Copies'],
  ])('rejects invalid print input', (item, expected) => {
    expect(validatePrintItem(item, master)).toContain(expected)
  })
})
