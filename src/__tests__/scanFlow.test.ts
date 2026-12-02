import { describe, expect, it } from 'vitest'
import { parseDirective } from '../lib/parser'
import { normaliseScanLocator, resolveDirective, type ScanSessionState } from '../lib/scanFlow'

const initial: ScanSessionState = { locator: null }

describe('normaliseScanLocator', () => {
  it.each([
    ['NA', 'OUT'],
    ['N-OUT', 'OUT'],
    ['#OUT.', 'OUT'],
    ['OUT.', 'OUT'],
    ['#A-01-02', 'A-01-02'],
    ['A-01-02', 'A-01-02'],
  ])('normalises %s to %s', (raw, expected) => {
    expect(normaliseScanLocator(raw)).toBe(expected)
  })
})

describe('resolveDirective scan session flow', () => {
  it('maps NA to OUT before any ticket is processed', () => {
    const resolution = resolveDirective(initial, parseDirective('NA'))
    expect(resolution.kind).toBe('locator')
    if (resolution.kind !== 'locator') return
    expect(resolution.state).toEqual({ locator: 'OUT' })
  })

  it('blocks a ticket when no locator was scanned', () => {
    const resolution = resolveDirective(initial, parseDirective('BCP36-9991.100'))
    expect(resolution.kind).toBe('blocked')
    if (resolution.kind !== 'blocked') return
    expect(resolution.message).toBe('Select or scan a locator first')
  })

  it('blocks deprecated KURASAN-IN command', () => {
    const armed = resolveDirective(initial, parseDirective('KURASAN-IN'))
    expect(armed.kind).toBe('blocked')
  })

  it.each(['OUT PREPARE', 'OUT-PREPARE', 'OUT_PREPARE', 'out prepare'])(
    'queues %s as an OUT PREPARE pending scan',
    (raw) => {
      const locator = resolveDirective(initial, parseDirective(raw))
      expect(locator.kind).toBe('locator')
      if (locator.kind !== 'locator') return

      const pending = resolveDirective(
        locator.state,
        parseDirective('BCP36-9991.100')
      )
      expect(pending.kind).toBe('pending')
      if (pending.kind !== 'pending') return
      expect(pending.locator).toBe('OUT PREPARE')
      expect(pending.parseVersion).toBe('canonical')
      expect(pending.item.item_name).toBe('BCP36-9991')
      expect(pending.item.qty).toBe(100)
    }
  )

  it('queues a normal pending scan with canonical parse version', () => {
    const locator = resolveDirective(initial, parseDirective('#A-01-02'))
    expect(locator.kind).toBe('locator')
    if (locator.kind !== 'locator') return

    const pending = resolveDirective(
      locator.state,
      parseDirective('BCP36-9991.100')
    )
    expect(pending.kind).toBe('pending')
    if (pending.kind !== 'pending') return
    expect(pending.locator).toBe('A-01-02')
    expect(pending.parseVersion).toBe('canonical')
  })
})
