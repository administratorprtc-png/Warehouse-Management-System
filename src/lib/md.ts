export interface MdItemLike {
  item_name: string
  unique_id: string | null
  is_manual?: boolean
  md_date: string | null
}

export const EXPIRED_LABEL = 'Expired'

const MMDD_RE = /\b((0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01]))\b/
const TRAILING_4_DIGITS_RE = /(?:^|\s)(\d{4})$/

/**
 * Extracts exactly 4 trailing digits from item_name (e.g. "HXH20-4B12 1102" -> "1102").
 * Falls back to MMDD from md_date for manual items.
 * Numbers shorter or longer than 4 digits are treated as normal item names (returns null).
 */
export function getMdToken(item: MdItemLike): string | null {
  const match = TRAILING_4_DIGITS_RE.exec(item.item_name.trim())
  if (match) {
    return match[1]
  }
  if (item.md_date) {
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.md_date.trim())
    if (isoMatch) {
      return `${isoMatch[2]}${isoMatch[3]}`
    }
  }
  return null
}

function makeValidDate(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

export function parseMmddDate(raw: string, year = new Date().getFullYear()): Date | null {
  const match = MMDD_RE.exec(raw)
  if (!match) return null
  return makeValidDate(year, Number(match[2]), Number(match[3]))
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  return makeValidDate(Number(match[1]), Number(match[2]), Number(match[3]))
}

export function getMdDate(item: MdItemLike, today = new Date()): Date | null {
  if (item.md_date) {
    const explicit = parseIsoDate(item.md_date)
    if (explicit) return explicit
  }
  return parseMmddDate(item.item_name, today.getFullYear())
}

export function isExpired(item: MdItemLike, today = new Date()): boolean {
  const mdDate = getMdDate(item, today)
  if (!mdDate) return false
  const endOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    23,
    59,
    59,
    999
  )
  return mdDate.getTime() <= endOfToday.getTime()
}

export function isManualItem(item: MdItemLike): boolean {
  if (item.is_manual === true) return true
  if (item.is_manual === undefined && item.unique_id === null) return true
  const uniqueId = (item.unique_id ?? '').toUpperCase()
  return (
    uniqueId.startsWith('MANUAL-') ||
    uniqueId.startsWith('-VACUM') ||
    item.item_name.toLowerCase().includes('manual')
  )
}

export function toIsoDate(date: Date): string {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function formatMdDate(date: Date | null, includeYear = true): string {
  if (!date) return '-'
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return includeYear ? `${dd}/${mm}/${date.getFullYear()}` : `${dd}/${mm}`
}
