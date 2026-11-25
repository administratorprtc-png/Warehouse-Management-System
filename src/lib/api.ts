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
  role: 'staff' | 'admin'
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
  if (error) {
    // If RPC fails (e.g. not yet applied in Supabase), fallback to direct delete from profiles
    const { error: deleteErr } = await (supabase as any)
      .from('profiles')
      .delete()
      .eq('id', userId)
    if (deleteErr) throw error
  }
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
  uniqueId: string,
  mdDate: string | null = null
): Promise<Item> {
  const { data, error } = await (supabase as any).rpc('scan_item', {
    p_locator_id: locatorId,
    p_item_name: itemName,
    p_qty: qty,
    p_unique_id: uniqueId,
    p_md_date: mdDate,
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
  const { data, error } = await fromTable('items')
    .insert({
      locator_id: locatorId,
      item_name: itemName,
      qty,
      unique_id: null,
      is_manual: true,
      md_date: mdDate,
    })
    .select()
    .single()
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
    unique_id?: string | null
    md_date?: string | null
    is_manual?: boolean
  }
): Promise<Item> {
  const payload: Record<string, unknown> = {
    item_name: fields.item_name.trim(),
    qty: fields.qty,
  }
  if (fields.unique_id !== undefined) {
    payload.unique_id = fields.unique_id === null ? null : fields.unique_id.trim()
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

export async function findItemByUniqueId(uniqueId: string): Promise<
  (Item & { locators: { id: string; code: string } | null }) | null
> {
  const { data, error } = await fromTable('items')
    .select('*, locators(id, code)')
    .eq('unique_id', uniqueId)
    .eq('status', 'in_storage')
    .gt('qty', 0)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data as (Item & { locators: { id: string; code: string } | null }) | null
}

// ─── Export data ──────────────────────────────────────────────────────────────

export interface ExportRow {
  Part: string
  Qty: number
  Unique: string
  Locator: string
  Time: string
  Keterangan: string
  MD: string
  Status: string
  NIK: string
  'Nama User': string
}

const EXPORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

export function formatExportTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const hours24 = date.getHours()
  const ampm = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  const hh = String(hours12).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const mon = EXPORT_MONTHS[date.getMonth()]
  const yy = String(date.getFullYear()).slice(-2)
  return `${hh}:${mm}:${ss} ${ampm} | ${dd}-${mon}-${yy}`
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
    Keterangan: row.keterangan ?? '',
    MD: mdToken ?? '',
    Status: expired ? EXPIRED_LABEL : 'Safe',
    NIK: row.user_nik ?? '',
    'Nama User': row.user_name ?? '',
  }
}

// ─── Outbound & Relocation Operations ─────────────────────────────────────────

export async function dispatchItem(params: {
  itemId: string
  qty: number
  orderNumber?: string
  destination?: string
  note?: string
}): Promise<void> {
  const { error } = await (supabase as any).rpc('dispatch_item', {
    p_item_id: params.itemId,
    p_qty: params.qty,
    p_order_number: params.orderNumber || null,
    p_destination: params.destination || null,
    p_note: params.note || null,
  })
  if (error) {
    // Fallback jika RPC belum diaplikasikan di remote DB: lakukan update manual
    const { data: item, error: fetchErr } = await fromTable('items')
      .select('*')
      .eq('id', params.itemId)
      .single()
    if (fetchErr) throw fetchErr

    const newQty = item.qty - params.qty
    if (newQty < 0) throw new Error('Kuantitas pengeluaran melebihi stok yang ada')

    const updatePayload: Record<string, unknown> = {
      qty: newQty,
      keterangan: 'OUT',
      updated_at: new Date().toISOString(),
    }
    if (newQty === 0) {
      updatePayload.status = 'dispatched'
      updatePayload.dispatched_at = new Date().toISOString()
      updatePayload.dispatch_note = params.note || null
    }

    const { error: updateErr } = await fromTable('items')
      .update(updatePayload)
      .eq('id', params.itemId)
    if (updateErr) throw updateErr

    // Catat log outbound
    await fromTable('outbound_transactions').insert({
      item_id: item.id,
      locator_id: item.locator_id,
      item_name: item.item_name,
      qty: params.qty,
      unique_id: item.unique_id,
      md_date: item.md_date,
      is_expired: isExpired(item, new Date()),
      order_number: params.orderNumber || null,
      destination: params.destination || null,
      note: params.note || null,
      user_nik: item.user_nik || 'STAFF',
      user_name: item.user_name || 'Staff Operator',
    })
  }
}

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
  if (error) {
    // Fallback jika RPC belum ada
    const { data: item, error: fetchErr } = await fromTable('items')
      .select('*')
      .eq('id', params.itemId)
      .single()
    if (fetchErr) throw fetchErr

    if (item.locator_id === params.toLocatorId) {
      throw new Error('Lokator tujuan sama dengan lokator asal')
    }

    if (params.qty === item.qty) {
      const { error: updateErr } = await fromTable('items')
        .update({
          locator_id: params.toLocatorId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', item.id)
      if (updateErr) throw updateErr
    } else {
      const { error: updateErr } = await fromTable('items')
        .update({
          qty: item.qty - params.qty,
          updated_at: new Date().toISOString(),
        })
        .eq('id', item.id)
      if (updateErr) throw updateErr

      const { error: insertErr } = await fromTable('items').insert({
        locator_id: params.toLocatorId,
        item_name: item.item_name,
        qty: params.qty,
        unique_id: null,
        is_manual: true,
        md_date: item.md_date,
        user_nik: item.user_nik,
        user_name: item.user_name,
        status: 'in_storage',
      })
      if (insertErr) throw insertErr
    }

    // Catat log relokasi
    await fromTable('item_relocations').insert({
      item_id: item.id,
      from_locator_id: item.locator_id,
      to_locator_id: params.toLocatorId,
      item_name: item.item_name,
      unique_id: item.unique_id,
      qty: params.qty,
      user_nik: item.user_nik || 'STAFF',
      user_name: item.user_name || 'Staff Operator',
      note: params.note || null,
    })
  }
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
