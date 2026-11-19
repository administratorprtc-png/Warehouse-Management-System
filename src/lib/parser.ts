/**
 * Scan string parser.
 *
 * Hardware-scanner format: {item_name}.{qty}.{unique_id}
 * Example: JRY61-MA10.500.NER-WH26102300280084
 *
 * Rules:
 * - Parse from the right so item_name may contain dots.
 * - Trim whitespace, strip CR/LF the scanner may append.
 * - qty must be a non-negative integer.
 */

export interface ParsedScan {
  item_name: string
  qty: number
  unique_id: string
}

export interface ParseError {
  kind: 'format' | 'qty'
  raw: string
  message: string
}

export type ParseResult =
  | { ok: true; value: ParsedScan }
  | { ok: false; error: ParseError }

/** Regex: captures everything up to the last two dot-separated segments. */
const SCAN_RE = /^(.+)\.(\d+)\.([^.]+)$/

/**
 * Parses a raw scan string.
 *
 * @param raw - The raw string received from the scanner.
 * @returns ParseResult
 */
export function parseScan(raw: string): ParseResult {
  // Strip surrounding whitespace and common scanner appendages (CR, LF, NUL)
  const cleaned = raw.replace(/[\r\n\0]+/g, '').trim()

  if (!cleaned) {
    return {
      ok: false,
      error: {
        kind: 'format',
        raw,
        message: 'Format scan tidak dikenali: input kosong',
      },
    }
  }

  const match = SCAN_RE.exec(cleaned)
  if (!match) {
    return {
      ok: false,
      error: {
        kind: 'format',
        raw,
        message: `Format scan tidak dikenali: "${cleaned}"`,
      },
    }
  }

  const [, item_name, qtyStr, unique_id] = match
  const qty = parseInt(qtyStr, 10)

  // The regex already ensures qtyStr is \d+ so parseInt never produces NaN here,
  // but we guard against future changes.
  if (Number.isNaN(qty) || qty < 0) {
    return {
      ok: false,
      error: {
        kind: 'qty',
        raw,
        message: `Qty tidak valid: "${qtyStr}"`,
      },
    }
  }

  return { ok: true, value: { item_name, qty, unique_id } }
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
