import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
} from 'react'
import { getLogData, type ExportRow } from '../lib/api'
import { EXPIRED_LABEL } from '../lib/md'
import { exportToExcel } from '../lib/exportExcel'

type ColumnKey = keyof ExportRow

type PopoverState = {
  column: ColumnKey
  top: number
  left: number
  search: string
  selected: string[]
}

type Toast = { kind: 'success' | 'error'; text: string }

const TABLE_COLUMNS: ReadonlyArray<ColumnKey> = [
  'Part',
  'Qty',
  'Unique',
  'Locator',
  'Time',
  'Keterangan',
  'MD',
  'Status',
  'NIK',
  'Nama User',
]

const COLUMN_LABELS: Record<ColumnKey, string> = {
  Part: 'PART',
  Qty: 'QTY',
  Unique: 'UNIQUE',
  Locator: 'LOCATOR',
  Time: 'TIME',
  Keterangan: 'KETERANGAN',
  MD: 'MD',
  Status: 'STATUS',
  NIK: 'NIK',
  'Nama User': 'NAMA USER',
}

function formatNumber(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function statusLabel(row: ExportRow): string {
  return row.Status === EXPIRED_LABEL ? 'Item sudah Expired' : row.Status || 'Aktif'
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00`)
  date.setDate(date.getDate() + days)
  return formatLocalDate(date)
}

function weekEndingOf(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`)
  const daysUntilSaturday = (6 - date.getDay() + 7) % 7
  date.setDate(date.getDate() + daysUntilSaturday)
  return formatLocalDate(date)
}

function rangeStart(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toISOString()
}

function rangeEnd(isoDate: string): string {
  return new Date(`${isoDate}T23:59:59.999`).toISOString()
}

export function LogOutputPage() {
  const [rows, setRows] = useState<ExportRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [globalSearch, setGlobalSearch] = useState('')
  const [filters, setFilters] = useState<Partial<Record<ColumnKey, string[]>>>({})
  const [popover, setPopover] = useState<PopoverState | null>(null)
  const [from, setFrom] = useState(() => addDays(weekEndingOf(formatLocalDate(new Date())), -7))
  const [to, setTo] = useState(() => weekEndingOf(formatLocalDate(new Date())))
  const [toast, setToast] = useState<Toast | null>(null)

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await getLogData({
        from: from ? rangeStart(from) : undefined,
        to: to ? rangeEnd(to) : undefined,
      })
      setRows(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat log')
    } finally {
      setIsLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const valuesForColumn = useCallback(
    (column: ColumnKey) => [...new Set(rows.map((row) => String(row[column] ?? '')))],
    [rows]
  )

  const hasActiveFilter =
    globalSearch.trim().length > 0 || Object.keys(filters).length > 0

  const filteredRows = useMemo(() => {
    const globalQuery = globalSearch.trim().toLowerCase()
    const activeEntries = TABLE_COLUMNS.map((column) => ({
      column,
      allowed: filters[column],
    })).filter((entry) => entry.allowed && entry.allowed.length > 0)

    return rows.filter((row) => {
      if (
        globalQuery &&
        ![
          row.Part,
          row.Unique,
          row.Locator,
          row['Nama User'],
          statusLabel(row),
        ].some((value) => value.toLowerCase().includes(globalQuery))
      ) {
        return false
      }
      return activeEntries.every(({ column, allowed }) =>
        allowed?.includes(String(row[column] ?? ''))
      )
    })
  }, [rows, globalSearch, filters])

  const totalQty = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.Qty, 0),
    [filteredRows]
  )

  const setShortcut = (offset: number) => {
    const currentSaturday = weekEndingOf(formatLocalDate(new Date()))
    setFrom(addDays(currentSaturday, offset - 7))
    setTo(addDays(currentSaturday, offset))
  }

  const resetFilters = () => {
    setGlobalSearch('')
    setFilters({})
    setPopover(null)
  }

  const openPopover = (column: ColumnKey, event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    setPopover({
      column,
      top: rect.bottom + 4,
      left: Math.max(16, Math.min(rect.left, window.innerWidth - 272)),
      search: '',
      selected: filters[column] ?? valuesForColumn(column),
    })
  }

  const togglePopoverValue = (value: string) => {
    setPopover((prev) => {
      if (!prev) return prev
      const selected = prev.selected.includes(value)
        ? prev.selected.filter((item) => item !== value)
        : [...prev.selected, value]
      return { ...prev, selected }
    })
  }

  const applyPopover = () => {
    if (!popover) return
    const allValues = valuesForColumn(popover.column)
    setFilters((prev) => {
      const next = { ...prev }
      if (popover.selected.length === allValues.length) {
        delete next[popover.column]
      } else {
        next[popover.column] = popover.selected
      }
      return next
    })
    setPopover(null)
  }

  const clearColumnFilter = () => {
    if (!popover) return
    setFilters((prev) => {
      const next = { ...prev }
      delete next[popover.column]
      return next
    })
    setPopover(null)
  }

  const handleExport = async () => {
    if (filteredRows.length === 0) {
      setToast({ kind: 'error', text: 'Tidak ada data untuk diekspor.' })
      return
    }
    const now = new Date()
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    try {
      await (exportToExcel as unknown as (payload: ExportRow[], filename: string) => void | Promise<void>)(
        filteredRows,
        `log_${dateStr}.xlsx`
      )
      setToast({ kind: 'success', text: `log_${dateStr}.xlsx siap diunduh.` })
    } catch (err) {
      setToast({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengekspor data.',
      })
    }
  }

  const popoverValues = popover
    ? valuesForColumn(popover.column).filter((value) =>
        value.toLowerCase().includes(popover.search.trim().toLowerCase())
      )
    : []

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Log</h2>
          <span className="rounded bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
            ADMIN
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative w-64">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-500 pointer-events-none">
              search
            </span>
            <input
              type="search"
              value={globalSearch}
              onChange={(event) => setGlobalSearch(event.target.value)}
              placeholder="Cari..."
              className="h-12 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-12 shrink-0 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Reset Filters
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            aria-label="Refresh"
            title="Refresh"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-lg ${isLoading ? 'animate-spin' : ''}`}
            >
              refresh
            </span>
          </button>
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

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-base">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-md bg-red-600 px-3 py-1.5 text-white hover:bg-red-700"
            >
              Coba lagi
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-300 bg-white p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-semibold text-slate-500">
              Range Time (Sabtu):
            </span>
            <label className="flex items-center gap-1.5 text-xs">
              <span>Dari</span>
              <input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <span>Sampai</span>
              <input
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
              />
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShortcut(0)}
              className="rounded border border-[#1E3A8A] bg-blue-100 px-2.5 py-1 text-[11px] font-semibold text-[#1E3A8A]"
            >
              Minggu ini
            </button>
            <button
              type="button"
              onClick={() => setShortcut(-7)}
              className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
            >
              Minggu lalu
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-slate-300 bg-white">
          <div className="flex-1 overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200">
                  {TABLE_COLUMNS.map((column) => {
                    const isFiltered = Boolean(filters[column]?.length)
                    return (
                      <th
                        key={column}
                        scope="col"
                        className="border-r border-slate-200 px-2.5 py-2 last:border-r-0"
                      >
                        <div className="flex items-center justify-between gap-1.5 whitespace-nowrap">
                          <span className="text-[11px] font-bold uppercase text-slate-600">
                            {COLUMN_LABELS[column]}
                          </span>
                          <button
                            type="button"
                            onClick={(event) => openPopover(column, event)}
                            aria-label={`Filter ${COLUMN_LABELS[column]}`}
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                              isFiltered
                                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                                : 'border-slate-300 bg-white text-slate-500 hover:border-[#1E3A8A] hover:text-[#1E3A8A]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-sm">
                              arrow_drop_down
                            </span>
                          </button>
                        </div>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={TABLE_COLUMNS.length}
                      className="px-4 py-16 text-center text-sm text-slate-500"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined animate-spin text-2xl text-[#1E3A8A]">
                          progress_activity
                        </span>
                        <span className="font-semibold">Loading log...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={TABLE_COLUMNS.length}
                      className="px-4 py-16 text-center text-sm text-slate-500"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <span className="material-symbols-outlined text-4xl text-slate-300">
                          table_rows
                        </span>
                        <p className="font-bold text-slate-700">
                          {rows.length === 0
                            ? 'Belum ada log untuk rentang ini'
                            : 'No data matches your filters'}
                        </p>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100"
                          >
                            Reset Filters
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, index) => {
                    const isExpired = row.Status === EXPIRED_LABEL
                    return (
                      <tr
                        key={`${row.Unique || row.Part}-${row.Time}-${index}`}
                        className={`h-8 ${
                          isExpired
                            ? 'bg-red-50 text-red-900 hover:bg-red-100'
                            : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap">
                          {row.Part}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {row.Qty}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                          {row.Unique || '—'}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                          {row.Locator}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {row.Time}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 text-xs whitespace-nowrap">
                          {row.Keterangan || '—'}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                          {row.MD || '—'}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 whitespace-nowrap">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              isExpired
                                ? 'bg-red-600 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {statusLabel(row)}
                          </span>
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                          {row.NIK || '—'}
                        </td>
                        <td className="px-2.5 py-1 text-xs whitespace-nowrap">
                          {row['Nama User'] || '—'}
                        </td>
                      </tr>
                    )
                  })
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

      {popover && (
        <>
          <button
            type="button"
            aria-label="Tutup filter kolom"
            onClick={() => setPopover(null)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div
            className="fixed z-50 flex w-64 flex-col gap-2.5 rounded-md border border-slate-300 bg-white p-3 shadow-xl"
            style={{ top: popover.top, left: popover.left }}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <span className="text-[11px] font-bold uppercase text-slate-900">
                Filter: {COLUMN_LABELS[popover.column]}
              </span>
              <button
                type="button"
                onClick={() => setPopover(null)}
                aria-label="Tutup filter"
                className="text-slate-500 hover:text-slate-900"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            <div className="relative">
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-base text-slate-500 pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={popover.search}
                onChange={(event) =>
                  setPopover((prev) => prev && { ...prev, search: event.target.value })
                }
                placeholder="Cari nilai..."
                className="w-full rounded border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>

            <div className="flex max-h-44 flex-col gap-1 overflow-y-auto rounded border border-slate-200 bg-slate-50/50 p-1.5">
              {popoverValues.length === 0 ? (
                <p className="p-2 text-center text-xs text-slate-500">Tidak ada nilai</p>
              ) : (
                popoverValues.map((value) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-slate-900 hover:bg-white"
                  >
                    <input
                      type="checkbox"
                      checked={popover.selected.includes(value)}
                      onChange={() => togglePopoverValue(value)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1E3A8A]"
                    />
                    <span className="truncate">{value || '—'}</span>
                  </label>
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-1.5">
              <button
                type="button"
                onClick={clearColumnFilter}
                className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hapus Filter
              </button>
              <button
                type="button"
                onClick={applyPopover}
                className="rounded bg-[#1E3A8A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                Terapkan
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
