/**
 * Data-access layer — all Supabase calls are here, never in components.
 */
import { supabase } from './supabase'
import type { Database } from './database.types'
import {
  EXPIRED_LABEL,
  getMdToken,
  isExpired,
} from './md'
import type { PlannedLabel } from './label'

// ─── Re-exported types ────────────────────────────────────────────────────────

export type Locator = Database['public']['Tables']['locators']['Row']
export type Item    = Database['public']['Tables']['items']['Row']
export type OutboundTransaction = Database['public']['Tables']['outbound_transactions']['Row']
export type ItemRelocation = Database['public']['Tables']['item_relocations']['Row']

export interface LocatorSummary {
  id: string
  code: string
  description: string | null
  item_count: number
  total_qty: number
  last_item_name: string | null
  last_updated: string
  expired_count: number
  manual_count: number
  max_capacity: number
  used_capacity: number
  available_capacity: number
}

// Helper to access untyped table query builder when needed
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fromTable = (table: string) => (supabase as any).from(table)

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function getSession() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

// ─── Profiles / admin ─────────────────────────────────────────

export type Profile = Database['public']['Tables']['profiles']['Row']

export async function getProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('approved', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw error
  return (data ?? []) as Profile[]
}

export async function adminSetUser(
  userId: string,
  approved: boolean,
  role: 'staff' | 'admin' | 'user-desktop' | 'admin-pc' | 'super-admin'
): Promise<void> {
  const { error } = await (supabase as any).rpc('admin_set_user', {
    user_id: userId,
    approved,
    role,
  })
  if (error) throw error
}

export async function adminDeleteUser(userId: string): Promise<void> {
  const { error } = await (supabase as any).rpc('admin_delete_user', {
    target_user_id: userId,
  })
  if (error) throw error
}

export async function adminDeleteLocator(locatorId: string): Promise<void> {
  const { error } = await (supabase as any).rpc('admin_delete_locator', {
    locator_id: locatorId,
  })
  if (error) throw error
}

// ─── Locators ─────────────────────────────────────────────────────────────────

export async function getLocatorSummaries(): Promise<LocatorSummary[]> {
  const { data, error } = await supabase.rpc('get_locator_summary')
  if (error) throw error
  return (data ?? []) as LocatorSummary[]
}

export async function getLocatorById(id: string): Promise<Locator | null> {
  const { data, error } = await fromTable('locators')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .single()
  if (error) {
    if (error.code === 'PGRST116') return null
    throw error
  }
  return data as Locator
}

export async function getLocatorByCode(code: string): Promise<Locator | null> {
  const { data, error } = await fromTable('locators')
    .select('*')
    .eq('code', code.toUpperCase().trim())
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data as Locator | null
}

export async function createLocator(
  code: string,
  description?: string
): Promise<Locator> {
  const { data, error } = await fromTable('locators')
    .insert({ code: code.toUpperCase().trim(), description: description ?? null })
    .select()
    .single()
  if (error) throw error
  return data as Locator
}

export async function setLocatorCapacity(
  id: string,
  maxCapacity: number
): Promise<void> {
  const { error } = await (supabase as any).rpc('set_locator_capacity', {
    p_locator_id: id,
    p_max_capacity: maxCapacity,
  })
  if (error) throw error
}

export async function softDeleteLocator(id: string): Promise<void> {
  const { error } = await fromTable('locators')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function restoreLocator(id: string): Promise<void> {
  const { error } = await fromTable('locators')
    .update({ deleted_at: null })
    .eq('id', id)
  if (error) throw error
}

export async function getAllLocators(): Promise<Locator[]> {
  const { data, error } = await fromTable('locators')
    .select('*')
    .is('deleted_at', null)
    .order('code', { ascending: true })
  if (error) throw error
  return (data ?? []) as Locator[]
}

export async function updateLocator(
  id: string,
  code: string,
  description: string | null
): Promise<Locator> {
  const { data, error } = await fromTable('locators')
    .update({
      code: code.toUpperCase().trim(),
      description: description?.trim() || null,
    })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as Locator
}

// ─── Items ────────────────────────────────────────────────────────────────────

export async function getItemsByLocator(locatorId: string): Promise<Item[]> {
  const { data, error } = await fromTable('items')
    .select('*')
    .eq('locator_id', locatorId)
    .eq('status', 'in_storage')
    .gt('qty', 0)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Item[]
}

export async function createItem(
  locatorId: string,
  itemName: string,
  qty: number,
  mdDate: string | null = null,
  uniqueCode: string | null = null
): Promise<Item> {
  const { data, error } = await (supabase as any).rpc('scan_item', {
    p_locator_id: locatorId,
    p_item_name: itemName,
    p_qty: qty,
    p_md_date: mdDate,
    p_unique: uniqueCode,
  })
  if (error) throw error
  return data as Item
}

export async function createManualItem(
  locatorId: string,
  itemName: string,
  qty: number,
  mdDate: string | null
): Promise<Item> {
  const { data, error } = await (supabase as any).rpc('create_manual_item', {
    p_locator_id: locatorId,
    p_item_name: itemName,
    p_qty: qty,
    p_md_date: mdDate,
  })
  if (error) throw error
  return data as Item
}

export async function updateItemQty(id: string, qty: number): Promise<Item> {
  const { data, error } = await fromTable('items')
    .update({ qty, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as Item
}

export async function softDeleteItem(id: string): Promise<void> {
  const { error } = await fromTable('items')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function softDeleteItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await fromTable('items')
    .update({ deleted_at: new Date().toISOString() })
    .in('id', ids)
  if (error) throw error
}

export async function restoreItem(id: string): Promise<void> {
  const { error } = await fromTable('items')
    .update({ deleted_at: null })
    .eq('id', id)
  if (error) throw error
}

export async function getAllItems(): Promise<
  (Item & { locators: { code: string } | null })[]
> {
  const { data, error } = await fromTable('items')
    .select('*, locators(code)')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as (Item & { locators: { code: string } | null })[]
}

export async function updateItem(
  id: string,
  fields: {
    item_name: string
    qty: number
    md_date?: string | null
    is_manual?: boolean
  }
): Promise<Item> {
  const payload: Record<string, unknown> = {
    item_name: fields.item_name.trim(),
    qty: fields.qty,
  }
  if (fields.md_date !== undefined) payload.md_date = fields.md_date
  if (fields.is_manual !== undefined) payload.is_manual = fields.is_manual

  const { data, error } = await fromTable('items')
    .update(payload)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as Item
}

export async function findStockByPart(locatorId: string, part: string): Promise<
  (Item & { locators: { id: string; code: string } | null }) | null
> {
  const { data, error } = await fromTable('items')
    .select('*, locators(id, code)')
    .eq('locator_id', locatorId)
    .eq('item_name', part)
    .eq('status', 'in_storage')
    .gt('qty', 0)
    .is('deleted_at', null)
    .order('md_date', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as (Item & { locators: { id: string; code: string } | null }) | null
}

export interface ActiveItemByUnique {
  source: string
  itemId: string | null
  locatorId: string | null
  locatorCode: string | null
  itemName: string | null
  qty: number | null
  uniqueCode: string
}

export async function findActiveItemByUnique(uniqueCode: string): Promise<ActiveItemByUnique | null> {
  const normalized = uniqueCode.trim().toUpperCase()
  if (!normalized) return null
  const { data, error } = await (supabase as any).rpc('find_active_item_by_unique', {
    p_unique: normalized,
  })
  if (error) throw error
  const row = ((data ?? []) as Database['public']['Functions']['find_active_item_by_unique']['Returns'])[0]
  if (!row) return null
  return {
    source: row.source,
    itemId: row.item_id,
    locatorId: row.locator_id,
    locatorCode: row.locator_code,
    itemName: row.item_name,
    qty: row.qty,
    uniqueCode: row.unique_code ?? normalized,
  }
}

// ─── Export data ──────────────────────────────────────────────────────────────

export interface ExportRow {
  Part: string
  Qty: number
  Unique: string
  Locator: string
  Time: string
  Notes: string
  MD: string
  Status: string
  NIK: string
  'User Name': string
}

const EXPORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
  day: '2-digit',
  month: 'short',
  year: '2-digit',
})

export function formatExportTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts: Record<string, string> = {}
  for (const part of EXPORT_DATE_FORMAT.formatToParts(date)) {
    parts[part.type] = part.value
  }
  return `${parts.hour}:${parts.minute}:${parts.second} ${parts.dayPeriod} | ${parts.day}-${parts.month}-${parts.year}`
}

export function mapExportRow(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  row: any,
  today = new Date()
): ExportRow {
  const expired = isExpired(row, today)
  const mdToken = getMdToken(row)
  return {
    Part: row.item_name ?? '',
    Qty: row.qty ?? 0,
    Unique: row.unique_id ?? '',
    Locator: row.locators?.code ?? '',
    Time: formatExportTime(row.created_at),
    Notes: row.keterangan ?? '',
    MD: mdToken ?? '',
    Status: expired ? EXPIRED_LABEL : 'Active',
    NIK: row.user_nik ?? '',
    'User Name': row.user_name ?? '',
  }
}

// ─── Outbound & Relocation Operations ─────────────────────────────────────────

export async function relocateItem(params: {
  itemId: string
  toLocatorId: string
  qty: number
  note?: string
}): Promise<void> {
  const { error } = await (supabase as any).rpc('relocate_item', {
    p_item_id: params.itemId,
    p_to_locator_id: params.toLocatorId,
    p_qty: params.qty,
    p_note: params.note || null,
  })
  if (error) throw error
}

export async function getOutboundHistory(): Promise<OutboundTransaction[]> {
  const { data, error } = await fromTable('outbound_transactions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return []
  return (data ?? []) as OutboundTransaction[]
}

export async function getRelocationHistory(): Promise<ItemRelocation[]> {
  const { data, error } = await fromTable('item_relocations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return []
  return (data ?? []) as ItemRelocation[]
}

export async function getExportData(locatorId?: string): Promise<ExportRow[]> {
  let query = fromTable('items')
    .select('*, locators(code)')
    .is('deleted_at', null)
    .order('created_at', { ascending: true })

  if (locatorId) {
    query = query.eq('locator_id', locatorId)
  }

  const { data, error } = await query
  if (error) throw error

  const today = new Date()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => mapExportRow(row, today))
}

export async function getLogData(params: {
  from?: string
  to?: string
  markDeletedUsers?: boolean
} = {}): Promise<ExportRow[]> {
  const baseSelect = () =>
    fromTable('items').select('*, locators(code)').is('deleted_at', null)

  // IN/OUT/MOVE rows keep their creation time (existing behaviour).
  let standardQuery = baseSelect().order('created_at', { ascending: false })
  if (params.from) standardQuery = standardQuery.gte('created_at', params.from)
  if (params.to) standardQuery = standardQuery.lte('created_at', params.to)

  // THROW rows use the throw time (`updated_at`), so an item created outside
  // the range still appears when it is thrown inside the range.
  let throwQuery = baseSelect()
    .ilike('keterangan', 'THROW')
    .order('updated_at', { ascending: false })
  if (params.from) throwQuery = throwQuery.gte('updated_at', params.from)
  if (params.to) throwQuery = throwQuery.lte('updated_at', params.to)

  // The THROW log entry stores the real acting account (`created_by`, plus a
  // denormalized NIK/name snapshot). Use it instead of the item's historical
  // owner so the Log always shows who actually performed the throw.
  let throwLogQuery = fromTable('log_entry')
    .select('payload, created_by, occurred_at')
    .eq('event_type', 'THROW')
    .order('occurred_at', { ascending: false })
  if (params.from) throwLogQuery = throwLogQuery.gte('occurred_at', params.from)
  if (params.to) throwLogQuery = throwLogQuery.lte('occurred_at', params.to)

  const [standardResult, throwResult, throwLogResult] = await Promise.all([
    standardQuery,
    throwQuery,
    throwLogQuery,
  ])
  if (standardResult.error) throw standardResult.error
  if (throwResult.error) throw throwResult.error

  const isThrowRow = (row: Record<string, unknown>) =>
    String(row.keterangan ?? '').trim().toUpperCase() === 'THROW'
  const eventTime = (row: Record<string, unknown>) =>
    String((isThrowRow(row) ? row.updated_at : row.created_at) ?? '')

  const byId = new Map<string, Record<string, unknown>>()
  for (const row of [
    ...((standardResult.data ?? []) as Array<Record<string, unknown>>),
    ...((throwResult.data ?? []) as Array<Record<string, unknown>>),
  ]) {
    byId.set(String(row.id), row)
  }

  const rows = Array.from(byId.values()).sort(
    (a, b) => new Date(eventTime(b)).getTime() - new Date(eventTime(a)).getTime()
  )

  const actorKey = (value: unknown) => String(value ?? '').trim().toUpperCase()

  interface ThrowActor {
    nik: string
    name: string
    userId: string
  }

  const throwActorByKey = new Map<string, ThrowActor>()
  const throwActorIds = new Set<string>()
  const throwLogs = throwLogResult.error
    ? []
    : ((throwLogResult.data ?? []) as Array<{
        payload: Record<string, unknown> | null
        created_by: string | null
      }>)

  for (const entry of throwLogs) {
    const payload = entry.payload ?? {}
    const key = actorKey(payload.unique_code || payload.part)
    if (!key) continue
    const createdBy = String(entry.created_by ?? '').trim()
    if (createdBy) throwActorIds.add(createdBy)
    if (!throwActorByKey.has(key)) {
      throwActorByKey.set(key, {
        nik: String(payload.user_nik ?? '').trim(),
        name: String(payload.user_name ?? '').trim(),
        userId: createdBy,
      })
    }
  }

  const throwActorById = new Map<string, { nik: string; name: string }>()
  if (throwActorIds.size > 0) {
    const { data: actorProfiles, error: actorError } = await fromTable('profiles')
      .select('id, nik, name')
      .in('id', Array.from(throwActorIds))
    if (!actorError) {
      for (const profile of (actorProfiles ?? []) as Array<{
        id: string
        nik: string | null
        name: string | null
      }>) {
        throwActorById.set(String(profile.id), {
          nik: String(profile.nik ?? '').trim(),
          name: String(profile.name ?? '').trim(),
        })
      }
    }
  }

  for (const actor of throwActorByKey.values()) {
    if (actor.nik && actor.name) continue
    const profile = actor.userId ? throwActorById.get(actor.userId) : undefined
    if (!profile) continue
    if (!actor.nik) actor.nik = profile.nik
    if (!actor.name) actor.name = profile.name
  }

  const today = new Date()

  // Detect users that have been deleted by a super-admin. Items keep a
  // denormalized `user_nik`, so history stays but the account row is gone.
  // Only admins can read every profile (RLS), so skip it for other roles to
  // avoid mislabeling rows as Non-Active.
  let activeNiks: Set<string> | null = null
  if (params.markDeletedUsers) {
    const { data: profileRows, error: profileError } = await fromTable('profiles').select('nik')
    if (!profileError) {
      activeNiks = new Set(
        ((profileRows ?? []) as Array<{ nik: string | null }>)
          .map((profile) => String(profile.nik ?? '').trim().toUpperCase())
          .filter(Boolean)
      )
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return rows.map((row) => {
    const mapped = mapExportRow(row, today)
    mapped.Time = formatExportTime(eventTime(row))
    const note = String(mapped.Notes ?? '').trim()

    if (!note) {
      mapped.Notes = 'IN'
    } else if (note.toUpperCase() === 'THROW') {
      const reason = String(row.throw_reason ?? '').trim()
      mapped.Notes = reason ? `THROW: ${reason}` : 'THROW'
    }

    if (isThrowRow(row)) {
      const key = actorKey(row.unique_id || row.item_name)
      const actor = key ? throwActorByKey.get(key) : undefined
      if (actor) {
        if (actor.nik) mapped.NIK = actor.nik
        if (actor.name) mapped['User Name'] = actor.name
      }
    }

    const nik = String(mapped.NIK ?? '').trim().toUpperCase()
    if (activeNiks && nik && !activeNiks.has(nik)) {
      mapped.Status = 'Non-Active'
    }

    return mapped
  })
}

export interface InventoryRow {
  id: string
  locator: string
  part: string
  description: string | null
  qty: number
  md: string | null
  unique_code: string | null
  is_manual: boolean
  status: string
}

export async function getInventoryRows(params?: {
  locator?: string
  part?: string
}): Promise<InventoryRow[]> {
  const { data, error } = await (supabase as any).rpc('get_inventory_lots', {
    p_locator: params?.locator ?? null,
    p_part: params?.part ?? null,
  })
  if (error) throw error
  const rows = (data ?? []) as Database['public']['Functions']['get_inventory_lots']['Returns']
  return rows.map((row) => ({
    id: row.id,
    locator: row.locator,
    part: row.part ?? '',
    description: row.description,
    qty: row.qty,
    md: row.md,
    unique_code: row.unique_code,
    is_manual: row.is_manual,
    status: row.status,
  }))
}

export interface InventoryListingRow {
  id: string
  locator: string
  part: string
  description: string
  qty: number
  keterangan: string
  md: string
  unique_code: string
  is_manual: boolean
  time: string
}

export async function getInventoryListing(): Promise<InventoryListingRow[]> {
  const { data, error } = await (supabase as any).rpc('get_inventory_listing')
  if (error) throw error
  const rows = (data ?? []) as Database['public']['Functions']['get_inventory_listing']['Returns']
  return rows.map((row) => ({
    id: row.id,
    locator: row.locator ?? '',
    part: row.part ?? '',
    description: row.description ?? '',
    qty: row.qty ?? 0,
    keterangan: row.keterangan ?? '',
    md:
      getMdToken({
        item_name: row.part ?? '',
        unique_id: row.unique_code ?? null,
        md_date: row.md_date ?? null,
      }) ?? '',
    unique_code: row.unique_code ?? '',
    is_manual: row.is_manual,
    time: formatExportTime(row.created_at),
  }))
}

export async function markItemThrow(itemId: string, note?: string): Promise<string> {
  const { data, error } = await (supabase as any).rpc('mark_item_throw', {
    p_item_id: itemId,
    p_note: note ?? null,
  })
  if (error) throw error
  return data as string
}

export async function throwLot(params: {
  part: string
  qty: number
  uniqueCode?: string | null
}): Promise<void> {
  const { error } = await (supabase as any).rpc('throw_lot', {
    p_part: params.part,
    p_total_qty: params.qty,
    p_unique_code: params.uniqueCode ?? null,
  })
  if (error) throw error
}

export interface LogRow {
  id: string
  part: string
  qty: number
  unique: string
  locator: string
  time: string
  status: string
  week: string
}

export async function getLogRows(params?: {
  from?: string
  to?: string
}): Promise<LogRow[]> {
  const { data, error } = await (supabase as any).rpc('get_log_rows', {
    p_from: params?.from ?? null,
    p_to: params?.to ?? null,
  })
  if (error) throw error
  const rows = (data ?? []) as Database['public']['Functions']['get_log_rows']['Returns']
  return rows.map((row) => ({
    id: row.id,
    part: row.part ?? '',
    qty: row.qty ?? 0,
    unique: row.unique ?? '',
    locator: row.locator ?? '',
    time: row.time ?? '',
    status: row.status,
    week: row.week,
  }))
}

export interface MonitoringEventRow {
  operational_date: string
  shift: number
  event_type: 'IN' | 'MOVE' | 'OUT' | 'RE' | 'THROW'
  total_qty: number
  total_events: number
}

export async function getMonitoringEvents(params: {
  from: string
  to: string
}): Promise<MonitoringEventRow[]> {
  const { data, error } = await (supabase as any).rpc('get_monitoring_events', {
    p_from: params.from,
    p_to: params.to,
  })
  if (error) throw error
  return ((data ?? []) as MonitoringEventRow[]).map((row) => ({
    operational_date: row.operational_date,
    shift: Number(row.shift),
    event_type: row.event_type,
    total_qty: Number(row.total_qty ?? 0),
    total_events: Number(row.total_events ?? 0),
  }))
}

export async function archiveWeek(weekEnding: string): Promise<void> {
  const { error } = await (supabase as any).rpc('archive_week', {
    p_week_ending: weekEnding,
  })
  if (error) throw error
}

export interface PartMaster {
  part: string
  description: string | null
  color: string | null
  qty: number
  from_loc: string | null
  to_loc: string | null
  packing: string | null
  workcentre: string | null
  countpoint: boolean
  include: boolean
  needs_md: boolean
}

export async function getPartsMaster(): Promise<PartMaster[]> {
  const { data, error } = await fromTable('parts_master')
    .select('part, description, color, qty, from_loc, to_loc, packing, workcentre, countpoint, include, needs_md')
    .order('part', { ascending: true })
  if (error) throw error
  return (data ?? []) as PartMaster[]
}

// ─── Barcode data (printable parts) ───────────────────────────────────────────
// Backed by `parts_master`: only parts listed here can be printed as barcode.
// `qty` is the default quantity used by the Create Labels page.

export interface BarcodeDataRow {
  part: string
  description: string | null
  qty: number
  needs_md: boolean
}

export interface BarcodeDataInput {
  part: string
  description: string | null
  qty: number
}

export async function getBarcodeData(): Promise<BarcodeDataRow[]> {
  const { data, error } = await fromTable('parts_master')
    .select('part, description, qty, needs_md')
    .order('part', { ascending: true })
  if (error) throw error
  return (data ?? []) as BarcodeDataRow[]
}

export async function setBarcodeDataNeedsMd(part: string, needsMd: boolean): Promise<void> {
  const { error } = await fromTable('parts_master')
    .update({
      needs_md: needsMd,
      updated_at: new Date().toISOString(),
    })
    .eq('part', part)
  if (error) throw error
}

export async function createBarcodeData(input: BarcodeDataInput): Promise<void> {
  const { error } = await fromTable('parts_master').insert({
    part: input.part.trim().toUpperCase(),
    description: input.description?.trim() || null,
    qty: input.qty,
  })
  if (error) throw error
}

export async function updateBarcodeData(input: BarcodeDataInput): Promise<void> {
  const { error } = await fromTable('parts_master')
    .update({
      description: input.description?.trim() || null,
      qty: input.qty,
      updated_at: new Date().toISOString(),
    })
    .eq('part', input.part)
  if (error) throw error
}

export async function deleteBarcodeData(part: string): Promise<void> {
  const { error } = await fromTable('parts_master').delete().eq('part', part)
  if (error) throw error
}

export async function upsertBarcodeData(rows: BarcodeDataInput[]): Promise<number> {
  if (rows.length === 0) return 0
  const payload = rows.map((row) => ({
    part: row.part.trim().toUpperCase(),
    description: row.description?.trim() || null,
    qty: row.qty,
    updated_at: new Date().toISOString(),
  }))
  const { error } = await fromTable('parts_master').upsert(payload, { onConflict: 'part' })
  if (error) throw error
  return payload.length
}

export async function recordLabelPrint(params: {
  part: string
  qty: number
  printType: 'thermal' | 'a4'
  mode: 'Normal' | 'RE'
}): Promise<void> {
  const { error } = await (supabase as any).rpc('record_label', {
    p_part: params.part,
    p_qty: params.qty,
    p_print_type: params.printType,
    p_mode: params.mode,
  })
  if (error) throw error
}

export type PrintLabelRecord = Database['public']['Tables']['labels']['Row']

export async function createPrintLabels(params: {
  stationCode: string
  items: PlannedLabel[]
}): Promise<PrintLabelRecord[]> {
  const items = params.items.map((item) => ({
    part: item.part,
    print_name: item.printName ?? item.part,
    qty: item.qty,
    mode: item.mode,
    unique_code: item.uniqueCode,
    payload: item.payload,
    month_label: item.monthLabel ?? null,
    from_loc: item.fromLoc ?? null,
    to_loc: item.toLoc ?? null,
  }))
  const { data, error } = await (supabase as any).rpc('create_print_labels', {
    p_station_code: params.stationCode,
    p_items: items,
  })
  if (error) throw error
  return (data ?? []) as PrintLabelRecord[]
}

export async function getLabelByPart(part: string): Promise<PrintLabelRecord | null> {
  const { data, error } = await fromTable('labels')
    .select('*')
    .eq('part', part)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return (data as PrintLabelRecord | null) ?? null
}

const UNIQUE_LOOKUP_CHUNK = 200

/**
 * Returns the unique codes that already exist in `labels` within the given
 * time window (used to screen newly generated codes before printing).
 */
export async function findRecentLabelUniques(
  uniqueCodes: string[],
  since: string
): Promise<Set<string>> {
  const codes = [...new Set(uniqueCodes.map((code) => code.trim().toUpperCase()).filter(Boolean))]
  const found = new Set<string>()

  for (let index = 0; index < codes.length; index += UNIQUE_LOOKUP_CHUNK) {
    const chunk = codes.slice(index, index + UNIQUE_LOOKUP_CHUNK)
    const { data, error } = await fromTable('labels')
      .select('unique_code')
      .in('unique_code', chunk)
      .gte('created_at', since)
    if (error) throw error
    for (const row of (data ?? []) as Array<{ unique_code: string }>) {
      found.add(row.unique_code.trim().toUpperCase())
    }
  }

  return found
}

export interface PrintLogRow {
  id: string
  part: string
  qty: number
  mode: 'Normal' | 'RE'
  unique_code: string
  station_code: string | null
  created_at: string
  printed_at: string | null
}

export async function getPrintLog(params: {
  from?: string
  to?: string
} = {}): Promise<PrintLogRow[]> {
  let query = fromTable('labels')
    .select('id, part, qty, mode, unique_code, station_code, created_at, printed_at')
    .order('created_at', { ascending: false })
    .limit(5000)

  if (params.from) {
    query = query.gte('created_at', params.from)
  }
  if (params.to) {
    query = query.lte('created_at', params.to)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as PrintLogRow[]
}

export async function updatePrintLabelStatus(
  batchId: string,
  printerName: string,
  failedUniqueCodes: string[]
): Promise<void> {
  const { error } = await (supabase as any).rpc('update_print_label_status', {
    p_batch_id: batchId,
    p_printer_name: printerName,
    p_failed_unique_codes: failedUniqueCodes,
  })
  if (error) throw error
}

export interface PendingScanInput {
  locator: string
  locatorId?: string | null
  part: string
  description?: string | null
  qty: number
  partCode: string
  mode?: string | null
  parseVersion?: 'canonical' | 'legacy'
  labelId?: string | null
}

export async function createPendingScan(params: PendingScanInput): Promise<string> {
  const { data, error } = await (supabase as any).rpc('create_scan_pending', {
    p_locator: params.locator,
    p_locator_id: params.locatorId ?? null,
    p_part: params.part,
    p_description: params.description ?? null,
    p_qty: params.qty,
    p_unique_code: params.partCode,
    p_mode: params.mode ?? null,
    p_parse_version: params.parseVersion ?? 'canonical',
    p_label_id: params.labelId ?? null,
  })
  if (error) throw error
  return data as string
}

export async function submitPendingScan(pendingId: string): Promise<string | null> {
  const { data, error } = await (supabase as any).rpc('submit_scan', {
    p_pending_id: pendingId,
  })
  if (error) throw error
  return (data as string | null) ?? null
}

export interface SubmitOutScanInput {
  part: string
  qty: number
  unique?: string | null
  locatorId?: string | null
}

export async function submitOutScan(params: SubmitOutScanInput): Promise<string> {
  const { data, error } = await (supabase as any).rpc('submit_out_scan', {
    p_part: params.part,
    p_qty: params.qty,
    p_unique: params.unique ?? null,
    p_locator_id: params.locatorId ?? null,
  })
  if (error) throw error
  return data as string
}
