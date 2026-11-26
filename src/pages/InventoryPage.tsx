import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getInventoryRows,
  throwLot,
  type ExportRow,
  type InventoryRow,
} from '../lib/api'
import { exportToExcel } from '../lib/exportExcel'

type SearchMode = 'part' | 'locator'
type FilterKey = 'locator' | 'part' | 'description' | 'qty' | 'md' | 'status'

type Toast = { kind: 'success' | 'error'; text: string }

const EMPTY_FILTERS: Record<FilterKey, string> = {
  locator: '',
  part: '',
  description: '',
  qty: '',
  md: '',
  status: '',
}

const FILTER_KEYS: FilterKey[] = [
  'locator',
  'part',
  'description',
  'qty',
  'md',
  'status',
]

function formatNumber(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function statusLabel(row: InventoryRow): string {
  if (row.status.toLowerCase().includes('expired')) return 'Item sudah Expired'
  return row.status || 'Aktif'
}

function isExpired(row: InventoryRow): boolean {
  return row.status.toLowerCase().includes('expired')
}

export function InventoryPage() {
  const [rows, setRows] = useState<InventoryRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchMode, setSearchMode] = useState<SearchMode>('part')
  const [globalSearch, setGlobalSearch] = useState('')
  const [keyword, setKeyword] = useState('')
  const [columnFilters, setColumnFilters] = useState<Record<FilterKey, string>>(EMPTY_FILTERS)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [isThrowModalOpen, setIsThrowModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)

  const showToast = useCallback((kind: Toast['kind'], text: string) => {
    setToast({ kind, text })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const loadRows = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const trimmed = keyword.trim()
      const data = await getInventoryRows({
        part: searchMode === 'part' && trimmed ? trimmed : undefined,
        locator: searchMode === 'locator' && trimmed ? trimmed : undefined,
      })
      setRows(data)
      setSelectedIds((prev) => {
        const validIds = new Set(data.map((row) => row.id))
        return new Set([...prev].filter((id) => validIds.has(id)))
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat inventory')
    } finally {
      setIsLoading(false)
    }
  }, [keyword, searchMode])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRows()
    }, 200)
    return () => window.clearTimeout(timer)
  }, [loadRows])

  const filteredRows = useMemo(() => {
    const globalQuery = globalSearch.trim().toLowerCase()
    const activeFilters = FILTER_KEYS.map((key) => ({
      key,
      query: columnFilters[key].trim().toLowerCase(),
    })).filter((entry) => entry.query.length > 0)

    return rows.filter((row) => {
      if (
        globalQuery &&
        ![
          row.locator,
          row.part,
          row.description ?? '',
          row.md ?? '',
          row.unique_code ?? '',
        ].some((value) => value.toLowerCase().includes(globalQuery))
      ) {
        return false
      }

      return activeFilters.every(({ key, query }) => {
        const value =
          key === 'status'
            ? statusLabel(row)
            : key === 'description'
              ? row.description ?? ''
              : key === 'qty'
                ? String(row.qty)
                : key === 'md'
                  ? row.md ?? ''
                  : key === 'locator'
                    ? row.locator
                    : row.part
        return value.toLowerCase().includes(query)
      })
    })
  }, [rows, globalSearch, columnFilters])

  const totalQty = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.qty, 0),
    [filteredRows]
  )

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.id)),
    [rows, selectedIds]
  )

  const throwGroups = useMemo(() => {
    const groups = new Map<
      string,
      { part: string; qty: number; uniqueCode: string | null; locators: string[] }
    >()
    selectedRows.forEach((row) => {
      const current = groups.get(row.part) ?? {
        part: row.part,
        qty: 0,
        uniqueCode: row.unique_code,
        locators: [],
      }
      current.qty += row.qty
      if (current.uniqueCode !== row.unique_code) current.uniqueCode = null
      if (!current.locators.includes(row.locator)) current.locators.push(row.locator)
      groups.set(row.part, current)
    })
    return [...groups.values()]
  }, [selectedRows])

  const allocationRows = useMemo(
    () =>
      selectedRows
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((row, index) => ({
          row,
          cumulative: selectedRows
            .slice()
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(0, index + 1)
            .reduce((sum, item) => sum + item.qty, 0),
        })),
    [selectedRows]
  )

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((row) => selectedIds.has(row.id))

  const toggleRow = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      filteredRows.forEach((row) => {
        if (checked) next.add(row.id)
        else next.delete(row.id)
      })
      return next
    })
  }

  const resetFilters = () => {
    setGlobalSearch('')
    setKeyword('')
    setColumnFilters(EMPTY_FILTERS)
  }

  const handleExport = async () => {
    if (filteredRows.length === 0) {
      showToast('error', 'Tidak ada data untuk diekspor.')
      return
    }
    const data: ExportRow[] = filteredRows.map((row) => ({
      Part: row.part,
      Qty: row.qty,
      Unique: row.unique_code ?? '',
      Locator: row.locator,
      Time: '',
      Keterangan: row.is_manual ? 'Input Manual' : 'Scan Handheld',
      MD: row.md ?? '',
      Status: statusLabel(row),
      NIK: '',
      'Nama User': '',
    }))
    try {
      await (exportToExcel as unknown as (payload: ExportRow[], filename: string) => void | Promise<void>)(
        data,
        'INV-export.xlsx'
      )
      showToast('success', 'INV-export.xlsx siap diunduh.')
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengekspor data.')
    }
  }

  const confirmThrow = async () => {
    setIsSubmitting(true)
    try {
      for (const group of throwGroups) {
        await throwLot({
          part: group.part,
          qty: group.qty,
          uniqueCode: group.uniqueCode,
        })
      }
      setSelectedIds(new Set())
      setIsThrowModalOpen(false)
      await loadRows()
      showToast('success', `THROW berhasil untuk ${throwGroups.length} part.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memproses THROW.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Inventory (INV)</h2>
          <span className="rounded bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
            ADMIN
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-72">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-500 pointer-events-none">
              search
            </span>
            <input
              type="search"
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder="Cari Part atau Lokator..."
              className="h-12 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="flex h-12 shrink-0 items-center gap-2 rounded-md bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <span className="material-symbols-outlined text-lg">table_view</span>
            <span>Unduh Excel (.xlsx)</span>
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 p-5">
        {toast && (
          <div
            className={`flex items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm font-semibold ${
              toast.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">
                {toast.kind === 'success' ? 'check_circle' : 'error'}
              </span>
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Tutup notifikasi"
              className="text-lg leading-none"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-300 bg-white p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setSearchMode('part')}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  searchMode === 'part'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cari Part
              </button>
              <button
                type="button"
                onClick={() => setSearchMode('locator')}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  searchMode === 'locator'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cari Lokator
              </button>
            </div>
            <input
              type="text"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="Kata kunci..."
              className="w-64 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-4 rounded-md border border-blue-200 bg-blue-50/60 px-4 py-2">
            <div>
              <p className="font-mono text-[11px] font-semibold text-[#1E3A8A]">SUM(Qty)</p>
              <p className="text-xl font-semibold tabular-nums text-[#1E3A8A]">
                {formatNumber(totalQty)}
              </p>
            </div>
            <span className="material-symbols-outlined text-xl text-[#1E3A8A]">functions</span>
          </div>
        </div>

        {selectedRows.length > 0 && (
          <div className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-2">
            <span className="text-sm font-semibold text-red-900">
              {selectedRows.length} baris dipilih
            </span>
            <button
              type="button"
              onClick={() => setIsThrowModalOpen(true)}
              className="flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
            >
              <span className="material-symbols-outlined text-base">delete_forever</span>
              THROW ({selectedRows.length})
            </button>
          </div>
        )}

        <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-slate-300 bg-white">
          <div className="flex-1 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th className="w-9 border-r border-slate-200 px-2 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={(event) => toggleSelectAll(event.target.checked)}
                      aria-label="Pilih semua"
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[#1E3A8A]"
                    />
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Lokator
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Part
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Deskripsi
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-right text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Qty
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    MD
                  </th>
                  <th className="px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Status
                  </th>
                </tr>
                <tr className="border-b border-slate-200 bg-white">
                  <th className="border-r border-slate-200 px-2 py-1" />
                  <th className="border-r border-slate-200 px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.locator}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, locator: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-xs"
                    />
                  </th>
                  <th className="border-r border-slate-200 px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.part}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, part: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-xs"
                    />
                  </th>
                  <th className="border-r border-slate-200 px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.description}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, description: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs"
                    />
                  </th>
                  <th className="border-r border-slate-200 px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.qty}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, qty: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-right font-mono text-xs"
                    />
                  </th>
                  <th className="border-r border-slate-200 px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.md}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, md: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-xs"
                    />
                  </th>
                  <th className="px-1.5 py-1">
                    <input
                      type="text"
                      value={columnFilters.status}
                      onChange={(event) =>
                        setColumnFilters((prev) => ({ ...prev, status: event.target.value }))
                      }
                      placeholder="Filter..."
                      className="w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-sm text-slate-500">
                      <div className="flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined animate-spin text-2xl text-[#1E3A8A]">
                          progress_activity
                        </span>
                        <span className="font-semibold">Loading inventory...</span>
                      </div>
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-sm text-red-600">
                      <div className="flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined text-3xl">error</span>
                        <span>{error}</span>
                        <button
                          type="button"
                          onClick={() => void loadRows()}
                          className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 font-semibold hover:bg-red-100"
                        >
                          Coba lagi
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-sm text-slate-500">
                      Tidak ada data inventory yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr
                      key={row.id}
                      className={`h-8 ${
                        isExpired(row)
                          ? 'bg-red-50 text-red-900'
                          : selectedIds.has(row.id)
                            ? 'bg-blue-50/60'
                            : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="border-r border-slate-200 px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.id)}
                          onChange={(event) => toggleRow(row.id, event.target.checked)}
                          aria-label={`Pilih ${row.part}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-[#1E3A8A]"
                        />
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                        {row.locator}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap">
                        {row.part}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 text-xs whitespace-nowrap">
                        {row.description ?? '—'}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {formatNumber(row.qty)}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                        {row.md ?? '—'}
                      </td>
                      <td className="px-2.5 py-1 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              isExpired(row)
                                ? 'bg-red-600 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {statusLabel(row)}
                          </span>
                          {row.is_manual && (
                            <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              Manual
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-auto flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2">
            <span className="text-xs text-slate-600 tabular-nums">
              Menampilkan {filteredRows.length} / {rows.length} baris
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1E3A8A] tabular-nums">
              Total Qty: {formatNumber(totalQty)} pcs
            </span>
          </div>
        </div>
      </main>

      {isThrowModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <span className="material-symbols-outlined text-xl">warning</span>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    Confirm THROW these items?
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Alokasi lot berhenti tepat saat kumulatif mencapai total yang diminta.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-blue-100 px-3 py-1 font-mono text-[11px] font-semibold text-[#1E3A8A] tabular-nums">
                Kumulatif {formatNumber(totalQty)} / {formatNumber(totalQty)}
              </span>
            </div>

            <div>
              <h4 className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                1. Ringkasan Item Dipilih
              </h4>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-left">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="px-3 py-1.5 text-[11px] font-bold text-slate-600">Lokator</th>
                      <th className="px-3 py-1.5 text-[11px] font-bold text-slate-600">Part</th>
                      <th className="px-3 py-1.5 text-right text-[11px] font-bold text-slate-600">
                        Qty Diminta
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {throwGroups.map((group) => (
                      <tr key={group.part} className="h-8">
                        <td className="px-3 py-1 font-mono text-[11px]">
                          {group.locators.join(', ')}
                        </td>
                        <td className="px-3 py-1 font-mono text-[11px] font-bold">
                          {group.part}
                        </td>
                        <td className="px-3 py-1 text-right font-mono text-[11px] tabular-nums">
                          {formatNumber(group.qty)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                2. Alokasi Lot (FIFO / MD)
              </h4>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full border-collapse text-left">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="border-r border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        Lot / Unique
                      </th>
                      <th className="border-r border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        Lokator
                      </th>
                      <th className="border-r border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        Part
                      </th>
                      <th className="border-r border-slate-200 px-3 py-1.5 text-right text-[11px] font-bold text-slate-600">
                        Qty Tersedia
                      </th>
                      <th className="border-r border-slate-200 px-3 py-1.5 text-right text-[11px] font-bold text-slate-600">
                        Qty Diambil
                      </th>
                      <th className="px-3 py-1.5 text-right text-[11px] font-bold text-slate-600">
                        Kumulatif
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allocationRows.map(({ row, cumulative }) => (
                      <tr key={row.id} className="h-8">
                        <td className="border-r border-slate-200 px-3 py-1 font-mono text-[11px]">
                          {row.unique_code ?? 'MANUAL'}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-1 font-mono text-[11px]">
                          {row.locator}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-1 font-mono text-[11px]">
                          {row.part}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-1 text-right font-mono text-[11px] tabular-nums">
                          {formatNumber(row.qty)}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-1 text-right font-mono text-[11px] tabular-nums text-red-600">
                          {formatNumber(row.qty)}
                        </td>
                        <td className="px-3 py-1 text-right font-mono text-[11px] font-bold tabular-nums">
                          {formatNumber(cumulative)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setIsThrowModalOpen(false)}
                className="h-12 rounded-md bg-[#1E3A8A] px-5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void confirmThrow()}
                disabled={isSubmitting}
                className="h-12 rounded-md border border-red-600 bg-white px-5 text-sm font-semibold text-red-600 hover:bg-red-600 hover:text-white disabled:opacity-50"
              >
                {isSubmitting ? 'Memproses...' : `THROW (${selectedRows.length} lot)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
