import type { ParsedScan, ScanDirective } from './parser'

export interface ScanSessionState {
  locator: string | null
  mode: '' | 'K'
}

export type ScanResolution =
  | { kind: 'locator'; state: ScanSessionState; message: string }
  | { kind: 'return'; state: ScanSessionState; item: ParsedScan | null; message: string }
  | {
      kind: 'pending'
      state: ScanSessionState
      item: ParsedScan
      locator: string
      mode: '' | 'K'
      parseVersion: 'macro' | 'legacy'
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
      return { kind: 'blocked', state, message: 'Locator scan tidak dikenali' }
    }
    const next = { locator, mode: '' as const }
    return { kind: 'locator', state: next, message: `Locator ${locator} aktif` }
  }

  if (directive.kind === 'command' && directive.mode === 'K') {
    const next = { locator: normaliseScanLocator(directive.locator) ?? 'RETURN', mode: 'K' as const }
    return { kind: 'return', state: next, item: null, message: 'Mode RETURN (K) aktif' }
  }

  const item = directive.item
  if (!item) {
    return {
      kind: 'blocked',
      state,
      message: `Format scan tidak dikenali: "${directive.raw}"`,
    }
  }

  if (state.mode === 'K') {
    return {
      kind: 'return',
      state,
      item,
      message: `RETURN ${item.unique_id}`,
    }
  }

  if (!state.locator) {
    return {
      kind: 'blocked',
      state,
      message: 'Scan locator dulu sebelum memindai tiket',
    }
  }

  return {
    kind: 'pending',
    state,
    item,
    locator: state.locator,
    mode: state.mode,
    parseVersion: item.parse_version ?? 'macro',
    message: `Locator ${state.locator} siap untuk submit`,
  }
}
