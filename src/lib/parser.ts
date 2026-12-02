/**
 * Scan parser.
 *
 * Canonical formats: PART or PART.QTY.
 * Legacy format PART.QTY.UNIQUE is still accepted for old labels.
 * One QR code always represents exactly one Part Number.
 */

export type ParseVersion = 'canonical' | 'legacy'

export interface ParsedScan {
  item_name: string
  qty: number
  unique_id?: string
  parse_version: ParseVersion
}

export interface ParseError {
  kind: 'format' | 'qty'
  raw: string
  message: string
}

export type ParseResult =
  | { ok: true; value: ParsedScan }
  | { ok: false; error: ParseError }

export interface ScanDirective {
  kind: 'item' | 'locator'
  raw: string
  locator?: string
  item?: ParsedScan
}

const SCAN_RE = /^(.+)\.(\d+)\.([^.]+)$/

const cleanRaw = (raw: string): string => raw.replace(/[\r\n\0]+/g, '').trim()

const hasMultipleItems = (raw: string): boolean => /[,;]/.test(raw)

const formatError = (raw: string, cleaned: string, message?: string): ParseResult => ({
  ok: false,
  error: {
    kind: 'format',
    raw,
    message:
      message ??
      (cleaned
        ? `Unrecognized scan format: "${cleaned}"`
        : 'Unrecognized scan format: input is empty'),
  },
})

const qtyError = (raw: string, qtyStr: string): ParseResult => ({
  ok: false,
  error: { kind: 'qty', raw, message: `Invalid quantity: "${qtyStr}"` },
})

const parsed = (
  item_name: string,
  qty: number,
  parse_version: ParseVersion,
  unique_id?: string
): ParsedScan =>
  unique_id ? { item_name, qty, parse_version, unique_id } : { item_name, qty, parse_version }

const findQtyIndex = (
  segments: string[],
  knownParts: string[]
): number => {
  if (knownParts.length > 0) {
    const known = new Set(knownParts.map((part) => part.toUpperCase().trim()))
    for (let index = segments.length - 1; index >= 1; index -= 1) {
      const candidate = segments.slice(0, index).join('.').toUpperCase()
      if (known.has(candidate) && /^\d+$/.test(segments[index])) return index
    }
  }

  if (segments.length > 1 && /^\d+$/.test(segments[1])) return 1

  for (let index = segments.length - 1; index >= 1; index -= 1) {
    if (/^\d+$/.test(segments[index])) return index
  }

  return -1
}

export function parseScan(raw: string, knownParts: string[] = []): ParseResult {
  if (hasMultipleItems(raw)) {
    return formatError(
      raw,
      cleanRaw(raw),
      'Multiple items in one QR code are not allowed'
    )
  }

  const cleaned = cleanRaw(raw)
  if (!cleaned) return formatError(raw, cleaned)

  const segments = cleaned.split('.')

  if (segments.length === 1) {
    if (!segments[0]) return formatError(raw, cleaned)
    return { ok: true, value: parsed(segments[0], 1, 'canonical') }
  }

  const qtyIndex = findQtyIndex(segments, knownParts)
  if (qtyIndex === -1) return formatError(raw, cleaned)

  const item_name = segments.slice(0, qtyIndex).join('.')
  const qtyStr = segments[qtyIndex]
  const qty = parseInt(qtyStr, 10)
  if (Number.isNaN(qty) || qty <= 0) return qtyError(raw, qtyStr)
  if (!item_name) return formatError(raw, cleaned)

  const unique_id = segments.slice(qtyIndex + 1).join('.')

  return {
    ok: true,
    value: parsed(item_name, qty, unique_id ? 'legacy' : 'canonical', unique_id || undefined),
  }
}

export function parseScanLegacy(raw: string): ParseResult {
  if (hasMultipleItems(raw)) {
    return formatError(raw, cleanRaw(raw), 'Multiple items in one QR code are not allowed')
  }

  const cleaned = cleanRaw(raw)
  if (!cleaned) return formatError(raw, cleaned)

  const match = SCAN_RE.exec(cleaned)
  if (!match) return formatError(raw, cleaned)

  const [, item_name, qtyStr, unique_id] = match
  const qty = parseInt(qtyStr, 10)

  if (Number.isNaN(qty) || qty <= 0) return qtyError(raw, qtyStr)

  return { ok: true, value: parsed(item_name, qty, 'legacy', unique_id) }
}

export function parseDirective(raw: string, knownParts: string[] = []): ScanDirective {
  const cleaned = cleanRaw(raw)
  const upper = cleaned.toUpperCase()
  const compact = upper.replace(/\s+/g, ' ').trim()
  const squashed = upper.replace(/\s+/g, '')

  if (hasMultipleItems(raw) || upper === 'KURASAN-IN' || upper === 'RETURN') {
    return { kind: 'item', raw: cleaned }
  }

  if (/^OUT[\s_-]+PREPARE\.?$/.test(compact)) {
    return { kind: 'locator', raw: cleaned, locator: 'OUT PREPARE' }
  }

  if (
    upper === 'N-OUT' ||
    upper === 'NA' ||
    upper === 'OUT' ||
    compact === 'NA -> OUT' ||
    squashed === 'NA->OUT'
  ) {
    return { kind: 'locator', raw: cleaned, locator: 'OUT' }
  }

  if (upper.startsWith('#')) {
    const locator = upper.slice(1).replace(/^\.+|\.+$/g, '').trim()
    if (locator) return { kind: 'locator', raw: cleaned, locator }
  }

  const known = knownParts.some((part) => part.toUpperCase().trim() === upper)
  if (!known && /^[A-Z0-9]+(?:[-_][A-Z0-9]+)+$/.test(upper)) {
    return { kind: 'locator', raw: cleaned, locator: upper }
  }

  const result = parseScan(cleaned, knownParts)
  if (!result.ok) return { kind: 'item', raw: cleaned }
  return { kind: 'item', raw: cleaned, item: result.value }
}

export function formatScan(scan: ParsedScan): string {
  const part = scan.item_name.trim()
  return scan.qty > 1 ? `${part}.${scan.qty}` : part
}

export function normaliseLocatorCode(raw: string): {
  code: string
  warning?: string
} {
  const code = raw.toUpperCase().trim()
  if (!code) return { code }

  const looksLikeLocator = /^LOK-/i.test(code) || /^[A-Z0-9]{2,}-/.test(code)
  if (!looksLikeLocator) {
    return {
      code,
      warning: `Locator code "${code}" does not start with "LOK-" — check that it is correct.`,
    }
  }
  return { code }
}
