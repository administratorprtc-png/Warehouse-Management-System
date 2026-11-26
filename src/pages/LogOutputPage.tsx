import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  archiveWeek,
  getLogRows,
  type ExportRow,
  type LogRow,
} from '../lib/api'
import { exportToExcel } from '../lib/exportExcel'

type Tab = 'Log' | 'Output'
type FilterKey = 'part' | 'qty' | 'unique' | 'locator' | 'time' | 'status' | 'week'
type Toast = { kind: 'success' | 'error'; text: string }

const EMPTY_FILTERS: Record<FilterKey, string> = {
  part: '',
  qty: '',
  unique: '',
  locator: '',
  time: '',
  status: '',
  week: '',
}

const FILTER_KEYS: FilterKey[] = [
  'part',
  'qty',
  'unique',
  'locator',
  'time',
  'status',
  'week',
]

const COLUMN_LABELS: Record<FilterKey, string> = {
  part: 'Part',
  qty: 'Qty',
  unique: 'Unique',
  locator: 'Locator',
  time: 'Time',
  status: 'Status',
  week: 'Week Ending',
}

function formatNumber(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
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

function statusClass(status: string): string {
  if (status === 'OUT' || status === 'KURASAN-IN') {
    return 'bg-blue-100 text-[#1E3A8A]'
  }
  if (status === 'OUT PREPARE' || status === 'RE') {
    return 'bg-amber-100 text-amber-800'
  }
  if (status === 'RETURN') {
    return 'bg-emerald-100 text-emerald-800'
  }
  if (status === 'THROW') {
    return 'bg-red-600 text-white'
  }
  return 'border border-slate-300 bg-slate-50 text-slate-600'
}

export function LogOutputPage() {
  const [rows, setRows] = useState<LogRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<Tab>('Log')
  const [globalSearch, setGlobalSearch] = useState('')
  const [from, setFrom] = useState(() => addDays(weekEndingOf(formatLocalDate(new Date())), -7))
  const [to, setTo] = useState(() => weekEndingOf(formatLocalDate(new Date())))
  const [columnFilters, setColumnFilters] = useState<Record<FilterKey, string>>(EMPTY_FILTERS)
  const [toast, setToast] = useState<Toast | null>(null)
  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)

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
      const data = await getLogRows({ from, to })
      setRows(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat log output')
    } finally {
      setIsLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    void loadRows()
  }, [loadRows])

  const filteredRows = useMemo(() => {
    const globalQuery = globalSearch.trim().toLowerCase()
    const activeFilters = FILTER_KEYS.map((key) => ({
      key,
      query: columnFilters[key].trim().toLowerCase(),
    })).filter((entry) => entry.query.length > 0)

    return rows.filter((row) => {
      if (activeTab === 'Output' && row.status !== 'OUT' && row.status !== 'OUT PREPARE') {
        return false
      }
      if (row.week && from && row.week < from) return false
      if (row.week && to && row.week > to) return false
      if (
        globalQuery &&
        ![row.part, row.unique, row.status, row.locator].some((value) =>
          value.toLowerCase().includes(globalQuery)
        )
      ) {
        return false
      }
      return activeFilters.every(({ key, query }) => {
        const value = key === 'qty' ? String(row.qty) : row[key]
        return value.toLowerCase().includes(query)
      })
    })
  }, [rows, activeTab, globalSearch, from, to, columnFilters])

  const totalQty = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.qty, 0),
    [filteredRows]
  )

  const setShortcut = (offset: number) => {
    const currentSaturday = weekEndingOf(formatLocalDate(new Date()))
    setFrom(addDays(currentSaturday, offset - 7))
    setTo(addDays(currentSaturday, offset))
  }

  const resetFilters = () => {
    setGlobalSearch('')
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
      Unique: row.unique,
      Locator: row.locator,
      Time: row.time,
      Keterangan: row.status,
      MD: '',
      Status: row.status,
      NIK: '',
      'Nama User': '',
    }))
    try {
      await (exportToExcel as unknown as (payload: ExportRow[], filename: string) => void | Promise<void>)(
        data,
        'Log-Output-filtered.xlsx'
      )
      showToast('success', 'File Log-Output-filtered.xlsx siap diunduh.')
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengekspor data.')
    }
  }

  const handleArchive = async () => {
    const weekEnding = weekEndingOf(to)
    setIsArchiving(true)
    try {
      await archiveWeek(weekEnding)
      setIsArchiveConfirmOpen(false)
      await loadRows()
      showToast('success', `Minggu ending ${weekEnding} berhasil diarsipkan.`)
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengarsipkan minggu.')
    } finally {
      setIsArchiving(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Log &amp; Output</h2>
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
              placeholder="Cari Unique, Part, atau Status..."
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
          <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
            {(['Log', 'Output'] as Tab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded px-4 py-1.5 text-xs font-semibold ${
                  activeTab === tab
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-semibold text-slate-500">
              Week Ending (Sabtu):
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Reset Filters
          </button>
          <button
            type="button"
            onClick={() => setIsArchiveConfirmOpen(true)}
            className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <span className="material-symbols-outlined text-base">archive</span>
            Arsipkan Minggu
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-slate-300 bg-white">
          <div className="flex-1 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Part
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-right text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Qty
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Unique
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Locator
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Time
                  </th>
                  <th className="border-r border-slate-200 px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Status
                  </th>
                  <th className="px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-600 whitespace-nowrap">
                    Week Ending
                  </th>
                </tr>
                <tr className="border-b border-slate-200 bg-white">
                  {FILTER_KEYS.map((key) => (
                    <th
                      key={key}
                      className="border-r border-slate-200 px-1.5 py-1 last:border-r-0"
                    >
                      <input
                        type="text"
                        aria-label={`Filter ${COLUMN_LABELS[key]}`}
                        value={columnFilters[key]}
                        onChange={(event) =>
                          setColumnFilters((prev) => ({ ...prev, [key]: event.target.value }))
                        }
                        placeholder="Filter..."
                        className={`w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs ${
                          key === 'qty' ? 'text-right font-mono' : 'font-mono'
                        }`}
                      />
                    </th>
                  ))}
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
                        <span className="font-semibold">Loading log output...</span>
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
                      {rows.length === 0
                        ? 'Belum ada log untuk rentang minggu ini.'
                        : 'Tidak ada data yang cocok dengan filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, index) => (
                    <tr
                      key={`${row.id}-${index}`}
                      className={`h-8 hover:bg-blue-50/30 ${
                        index % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'
                      }`}
                    >
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap">
                        {row.part}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {formatNumber(row.qty)}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                        {row.unique}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
                        {row.locator}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {row.time}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-1 whitespace-nowrap">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${statusClass(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-2.5 py-1 font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {row.week}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-auto flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2">
            <span className="text-xs text-slate-600 tabular-nums">
              Menampilkan {filteredRows.length} baris
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1E3A8A] tabular-nums">
              Total Qty: {formatNumber(totalQty)} pcs
            </span>
          </div>
        </div>
      </main>

      {isArchiveConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700">
                <span className="material-symbols-outlined text-xl">archive</span>
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Arsipkan Minggu?</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Log dengan week ending {weekEndingOf(to)} akan diarsipkan.
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-3 border-t border-slate-200 pt-3">
              <button
                type="button"
                autoFocus
                onClick={() => setIsArchiveConfirmOpen(false)}
                className="h-12 rounded-md bg-[#1E3A8A] px-5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleArchive()}
                disabled={isArchiving}
                className="h-12 rounded-md border border-red-600 bg-white px-5 text-sm font-semibold text-red-600 hover:bg-red-600 hover:text-white disabled:opacity-50"
              >
                {isArchiving ? 'Memproses...' : 'Arsipkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
