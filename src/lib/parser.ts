/**
 * Scan string parser.
 *
 * Hardware-scanner format: {item_name}.{qty}.{unique_id}
 * Example: JRY61-MA10.500.NER-WH26102300280084
 *
 * Rules:
 * - Macro: Part is the segment before the first dot when the next segment is
 *   numeric; qty is that segment and Unique is the rest (dots included).
 *   Otherwise the last numeric segment is qty so dotted item names still parse.
 * - Legacy backfill: parse from the right so item_name may contain dots.
 * - Trim whitespace, strip CR/LF the scanner may append.
 * - qty must be a non-negative integer.
 */

export interface ParsedScan {
  item_name: string
  qty: number
  unique_id: string
  parse_version?: 'macro' | 'legacy'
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
  kind: 'item' | 'locator' | 'command'
  raw: string
  locator?: string
  mode?: '' | 'K'
  item?: ParsedScan
}

/** Regex: captures everything up to the last two dot-separated segments. */
const SCAN_RE = /^(.+)\.(\d+)\.([^.]+)$/

const cleanRaw = (raw: string): string => raw.replace(/[\r\n\0]+/g, '').trim()

const formatError = (raw: string, cleaned: string): ParseResult => ({
  ok: false,
  error: {
    kind: 'format',
    raw,
    message: cleaned
      ? `Format scan tidak dikenali: "${cleaned}"`
      : 'Format scan tidak dikenali: input kosong',
  },
})

const qtyError = (raw: string, qtyStr: string): ParseResult => ({
  ok: false,
  error: {
    kind: 'qty',
    raw,
    message: `Qty tidak valid: "${qtyStr}"`,
  },
})

const parsed = (
  item_name: string,
  qty: number,
  unique_id: string,
  parse_version: 'macro' | 'legacy'
): ParsedScan => ({ item_name, qty, unique_id, parse_version })

export function parseScan(raw: string): ParseResult {
  const cleaned = cleanRaw(raw)

  if (!cleaned) return formatError(raw, cleaned)

  const segments = cleaned.split('.')
  if (segments.length < 3 || !segments[0]) return formatError(raw, cleaned)

  let qtyIndex = -1

  if (/^\d+$/.test(segments[1])) {
    qtyIndex = 1
  } else {
    for (let i = segments.length - 2; i >= 1; i -= 1) {
      if (/^\d+$/.test(segments[i])) {
        qtyIndex = i
        break
      }
    }
  }

  if (qtyIndex === -1) return formatError(raw, cleaned)

  const item_name =
    qtyIndex === 1 ? segments[0] : segments.slice(0, qtyIndex).join('.')
  const qtyStr = segments[qtyIndex]
  const qty = parseInt(qtyStr, 10)
  if (Number.isNaN(qty) || qty < 0) return qtyError(raw, qtyStr)

  const unique_id = segments.slice(qtyIndex + 1).join('.')
  if (!unique_id) return formatError(raw, cleaned)

  return { ok: true, value: parsed(item_name, qty, unique_id, 'macro') }
}

export function parseScanLegacy(raw: string): ParseResult {
  const cleaned = cleanRaw(raw)

  if (!cleaned) return formatError(raw, cleaned)

  const match = SCAN_RE.exec(cleaned)
  if (!match) return formatError(raw, cleaned)

  const [, item_name, qtyStr, unique_id] = match
  const qty = parseInt(qtyStr, 10)

  if (Number.isNaN(qty) || qty < 0) return qtyError(raw, qtyStr)

  return {
    ok: true,
    value: parsed(item_name, qty, unique_id, 'legacy'),
  }
}

export function parseDirective(raw: string): ScanDirective {
  const cleaned = cleanRaw(raw)
  const upper = cleaned.toUpperCase()
  const compact = upper.replace(/\s+/g, ' ').trim()
  const squashed = upper.replace(/\s+/g, '')

  if (upper === 'KURASAN-IN') {
    return { kind: 'command', raw: cleaned, locator: 'RETURN', mode: 'K' }
  }

  if (/^OUT[\s_-]+PREPARE\.?$/.test(compact)) {
    return { kind: 'locator', raw: cleaned, locator: 'OUT PREPARE', mode: '' }
  }

  if (
    upper === 'N-OUT' ||
    upper === 'NA' ||
    upper === 'OUT' ||
    compact === 'NA -> OUT' ||
    squashed === 'NA->OUT'
  ) {
    return { kind: 'locator', raw: cleaned, locator: 'OUT', mode: '' }
  }

  if (upper.startsWith('#')) {
    const locator = upper.slice(1).replace(/^\.+|\.+$/g, '').trim()
    if (locator) {
      return { kind: 'locator', raw: cleaned, locator, mode: '' }
    }
  }

  if (/^[A-Z0-9]+(?:[-_][A-Z0-9]+)+$/.test(upper)) {
    return { kind: 'locator', raw: cleaned, locator: upper, mode: '' }
  }

  const result = parseScan(cleaned)
  if (!result.ok) {
    return { kind: 'item', raw: cleaned, mode: '' }
  }
  return { kind: 'item', raw: cleaned, mode: '', item: result.value }
}

/**
 * Formats a ParsedScan back to its canonical string.
 * This is the string stored in the QR code.
 */
export function formatScan(scan: ParsedScan): string {
  return `${scan.item_name}.${scan.qty}.${scan.unique_id}`
}

/**
 * Locator code normalisation.
 * Uppercases and trims. Optionally warns if not LOK-* shaped.
 */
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
      warning: `Kode lokator "${code}" tidak diawali "LOK-" — pastikan sudah benar.`,
    }
  }
  return { code }
}
