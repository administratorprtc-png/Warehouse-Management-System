import { formatScan, parseScan } from './parser'

export type LabelMode = 'Normal' | 'RE'

export interface LabelStation {
  code: string
}

export interface PrintLabelItemInput {
  part: string
  qty: number
  copies: number
  mode: LabelMode
  sourceUnique?: string | null
  fromLoc?: string | null
  toLoc?: string | null
  monthLabel?: string | null
}

export interface PlannedLabel extends PrintLabelItemInput {
  uniqueCode: string
  payload: string
  copyIndex: number
}

const STATION_KEY = 'wms.labelStationCode'
const STATION_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

let lastGeneratedUnique = ''

export function normalizeStationCode(raw: string): string | null {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!cleaned) return null
  return cleaned.slice(-6).padStart(6, '0')
}

export function generateStationCode(): string {
  const bytes = new Uint8Array(6)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (byte) => STATION_ALPHABET[byte % STATION_ALPHABET.length]).join('')
}

export function getStationCode(): string {
  const configured = normalizeStationCode(
    (import.meta.env.VITE_LABEL_STATION_CODE as string | undefined) ?? ''
  )
  if (configured) return configured

  if (typeof localStorage === 'undefined') return generateStationCode()

  const stored = normalizeStationCode(localStorage.getItem(STATION_KEY) ?? '')
  if (stored) return stored

  const generated = generateStationCode()
  localStorage.setItem(STATION_KEY, generated)
  return generated
}

export function setStationCode(raw: string): string {
  const normalized = normalizeStationCode(raw)
  if (!normalized) throw new Error('Kode station minimal 1 karakter alfanumerik')
  if (typeof localStorage !== 'undefined') localStorage.setItem(STATION_KEY, normalized)
  return normalized
}

export function formatMonthLabel(date = new Date()): string {
  return `${MONTHS[date.getMonth()]}-${String(date.getFullYear()).slice(-2)}`
}

export function formatExcelUnique(
  rawStationCode: string,
  date = new Date(),
  previousUnique = ''
): string {
  const stationCode = normalizeStationCode(rawStationCode) ?? '000000'
  const year = String(date.getFullYear()).slice(-2)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  const second = String(date.getSeconds()).padStart(2, '0')
  const timestamp = Number(`${year}${month}${day}${hour}${minute}${second}`)
  let numeric = timestamp * 100 + Math.round(date.getMilliseconds() / 10)
  let unique = `${stationCode}${numeric}`

  while (unique <= previousUnique) {
    numeric += 1
    unique = `${stationCode}${numeric}`
  }

  return unique
}

export function nextExcelUnique(rawStationCode: string): string {
  const unique = formatExcelUnique(rawStationCode, new Date(), lastGeneratedUnique)
  lastGeneratedUnique = unique
  return unique
}

export function buildLabelPayload(
  item: Pick<PrintLabelItemInput, 'part' | 'qty'>,
  uniqueCode: string
): string {
  return formatScan({
    item_name: item.part,
    qty: item.qty,
    unique_id: uniqueCode,
    parse_version: 'macro',
  })
}

export function validatePrintItem(
  item: PrintLabelItemInput,
  availableParts: Array<{ part: string }>
): string | null {
  if (!item.part.trim()) return 'Part wajib dipilih'
  if (!availableParts.some((part) => part.part === item.part)) {
    return `Part ${item.part} tidak ada di parts_master`
  }
  if (!Number.isInteger(item.qty) || item.qty <= 0) return 'Qty harus bilangan bulat lebih dari nol'
  if (!Number.isInteger(item.copies) || item.copies < 1 || item.copies > 100) {
    return 'Jumlah copy harus antara 1 dan 100'
  }
  if (item.mode !== 'Normal' && item.mode !== 'RE') return 'Mode label tidak valid'
  if (item.mode === 'RE' && !item.sourceUnique?.trim()) {
    return 'Mode RE memerlukan Unique induk'
  }
  if (item.sourceUnique?.includes('.')) return 'Unique induk tidak boleh mengandung titik'
  return null
}

export function buildPrintPlan(
  items: PrintLabelItemInput[],
  rawStationCode: string,
  date = new Date(),
  previousUnique = ''
): PlannedLabel[] {
  const rows: PlannedLabel[] = []

  for (const item of items) {
    for (let copyIndex = 1; copyIndex <= item.copies; copyIndex += 1) {
      const uniqueCode = formatExcelUnique(rawStationCode, date, previousUnique)
      previousUnique = uniqueCode
      rows.push({
        ...item,
        uniqueCode,
        payload: buildLabelPayload(item, uniqueCode),
        copyIndex,
      })
    }
  }

  return rows
}

export function parsePlannedPayload(payload: string) {
  return parseScan(payload)
}
