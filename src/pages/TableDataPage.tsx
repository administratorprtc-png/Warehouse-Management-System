import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getExportData, type ExportRow } from '../lib/api'
import { EXPIRED_LABEL } from '../lib/md'
import { PrintecLogo } from '../components/PrintecLogo'
import { ProfileButton } from '../components/ProfileDrawer'

const TABLE_COLUMNS: ReadonlyArray<keyof ExportRow> = [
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

export function TableDataPage() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<ExportRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<Partial<Record<keyof ExportRow, string>>>({})

  const loadData = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const data = await getExportData()
      setRows(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat tabel data')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const hasActiveFilter = useMemo(
    () => Object.values(filters).some((v) => (v ?? '').trim().length > 0),
    [filters]
  )

  const filteredRows = useMemo(() => {
    const activeEntries = TABLE_COLUMNS.map((col) => ({
      col,
      query: (filters[col] ?? '').trim().toLowerCase(),
    })).filter((entry) => entry.query.length > 0)

    if (activeEntries.length === 0) return rows

    return rows.filter((row) =>
      activeEntries.every(({ col, query }) =>
        String(row[col] ?? '').toLowerCase().includes(query)
      )
    )
  }, [rows, filters])

  const handleFilterChange = (col: keyof ExportRow, value: string) => {
    setFilters((prev) => ({ ...prev, [col]: value }))
  }

  const clearFilters = () => {
    setFilters({})
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 shadow-xs">
        <button
          type="button"
          onClick={() => navigate('/admin')}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95 transition"
          title="Kembali ke Admin"
        >
          <span className="material-symbols-rounded text-xl">arrow_back</span>
        </button>
        <PrintecLogo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">Tabel Data</h1>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-[#1E3A8A]">
              {filteredRows.length} / {rows.length}
            </span>
          </div>
          <p className="truncate text-xs text-slate-500">
            Tampilan data 10 kolom sesuai format Excel export
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition"
            >
              <span className="material-symbols-rounded text-base">filter_alt_off</span>
              <span>Reset Filter</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            title="Muat ulang data"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95 transition disabled:opacity-50"
          >
            <span
              className={`material-symbols-rounded text-xl ${
                isLoading ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
          </button>
          <ProfileButton />
        </div>
      </header>

      <main className="flex-1 p-4 md:p-6">
        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
            <div className="flex items-center gap-2">
              <span className="material-symbols-rounded text-lg">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-xl bg-red-600 px-3 py-1.5 text-white hover:bg-red-700"
            >
              Coba Lagi
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {TABLE_COLUMNS.map((col) => (
                    <th
                      key={col}
                      scope="col"
                      className="px-3 py-2.5 align-top font-bold text-slate-700 border-r last:border-r-0 border-slate-200 whitespace-nowrap"
                    >
                      <div className="mb-1.5 text-[11px] uppercase tracking-wider text-slate-600">
                        {col}
                      </div>
                      <input
                        type="text"
                        aria-label={`Filter ${col}`}
                        value={filters[col] ?? ''}
                        onChange={(e) => handleFilterChange(col, e.target.value)}
                        placeholder={`Filter ${col}...`}
                        className="w-full min-w-[100px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-normal text-slate-800 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={TABLE_COLUMNS.length}
                      className="px-4 py-16 text-center text-slate-500"
                    >
                      <div className="flex flex-col items-center justify-center gap-2">
                        <span className="material-symbols-rounded animate-spin text-2xl text-[#1E3A8A]">
                          progress_activity
                        </span>
                        <span className="text-xs font-semibold">Memuat data...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={TABLE_COLUMNS.length}
                      className="px-4 py-16 text-center text-slate-500"
                    >
                      <div className="flex flex-col items-center justify-center gap-2">
                        <span className="material-symbols-rounded text-4xl text-slate-300">
                          table_rows
                        </span>
                        <p className="text-sm font-bold text-slate-700">
                          {rows.length === 0
                            ? 'Belum ada data item'
                            : 'Tidak ada data yang cocok dengan filter'}
                        </p>
                        {hasActiveFilter && (
                          <button
                            type="button"
                            onClick={clearFilters}
                            className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-100"
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, index) => {
                    const isRowExpired = row.Status === EXPIRED_LABEL
                    return (
                      <tr
                        key={`${row.Unique || row.Part}-${row.Time}-${index}`}
                        className={
                          isRowExpired
                            ? 'bg-red-50/70 hover:bg-red-50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                          {row.Part}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {row.Qty}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {row.Unique || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-[#1E3A8A] whitespace-nowrap">
                          {row.Locator}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {row.Time}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.Keterangan ? (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                row.Keterangan === 'OUT'
                                  ? 'bg-amber-100 text-amber-800'
                                  : row.Keterangan.startsWith('MOVE')
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {row.Keterangan}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {row.MD || '—'}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              isRowExpired
                                ? 'bg-red-100 text-red-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {row.Status}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {row.NIK || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {row['Nama User'] || '—'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  )
}

