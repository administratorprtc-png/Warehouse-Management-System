import { formatScan, type ParsedScan } from './parser'

export interface OutScanQueueItem {
  key: string
  requestId: string
  part: string
  qty: number
  unique: string | null
  partCode: string
  parseVersion: ParsedScan['parse_version']
}

/**
 * Identity for an OUT scan. Label uniques are globally unique, so they are the
 * preferred key; scans without a unique fall back to the raw scanned text.
 */
export function outScanKey(raw: string, unique?: string | null): string {
  const normalizedUnique = unique?.trim().toUpperCase()
  if (normalizedUnique) return normalizedUnique
  return raw.trim().toUpperCase()
}

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function createOutScanItem(raw: string, scan: ParsedScan): OutScanQueueItem {
  const unique = scan.unique_id?.trim().toUpperCase() || null
  return {
    key: outScanKey(raw, unique),
    requestId: createRequestId(),
    part: scan.item_name,
    qty: scan.qty,
    unique,
    partCode: unique ?? formatScan(scan),
    parseVersion: scan.parse_version,
  }
}
