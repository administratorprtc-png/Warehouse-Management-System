import type { ParsedScan, ScanDirective } from './parser'

export interface ScanSessionState {
  locator: string | null
}

export type ScanResolution =
  | { kind: 'locator'; state: ScanSessionState; message: string }
  | {
      kind: 'pending'
      state: ScanSessionState
      item: ParsedScan
      locator: string
      parseVersion: ParsedScan['parse_version']
      message: string
    }
  | { kind: 'blocked'; state: ScanSessionState; message: string }

export function normaliseScanLocator(raw: string | null | undefined): string | null {
  const upper = raw?.trim().toUpperCase() ?? ''
  if (!upper) return null
  if (upper === 'NA' || upper === 'N-OUT' || upper === '#OUT.' || upper === 'OUT.') {
    return 'OUT'
  }
  const cleaned = upper.replace(/^#+/, '').replace(/\.+$/, '')
  return cleaned || null
}

export function resolveDirective(
  state: ScanSessionState,
  directive: ScanDirective
): ScanResolution {
  if (directive.kind === 'locator') {
    const locator = normaliseScanLocator(directive.locator)
    if (!locator) {
      return { kind: 'blocked', state, message: 'Locator scan not recognized' }
    }
    const next = { locator }
    return { kind: 'locator', state: next, message: `Locator ${locator} active` }
  }

  const item = directive.item
  if (!item) {
    return {
      kind: 'blocked',
      state,
      message: `Unrecognized scan format: "${directive.raw}"`,
    }
  }

  if (!state.locator) {
    return {
      kind: 'blocked',
      state,
      message: 'Select or scan a locator first',
    }
  }

  return {
    kind: 'pending',
    state,
    item,
    locator: state.locator,
    parseVersion: item.parse_version,
    message: `Locator ${state.locator} ready to submit`,
  }
}
