import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  adminDeleteLocator,
  getLocatorSummaries,
  getItemsByLocator,
  softDeleteItem,
  type Item,
  type LocatorSummary,
} from '../lib/api'
import { exportToExcel } from '../lib/exportExcel'
import { useProfileDrawer } from '../components/ProfileDrawer'

export function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { openDrawer } = useProfileDrawer()

  const [locators, setLocators] = useState<LocatorSummary[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loadingLocators, setLoadingLocators] = useState(true)
  const [loadingItems, setLoadingItems] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Deletion modals
  const [locatorToDelete, setLocatorToDelete] = useState<LocatorSummary | null>(null)
  const [itemToDelete, setItemToDelete] = useState<Item | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const selectedId = searchParams.get('lokator') ?? ''
  const selectedLocator = useMemo(
    () => locators.find((l) => l.id === selectedId) ?? null,
    [locators, selectedId]
  )

  const notify = useCallback((message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(null), 3500)
  }, [])

  // Format current time as HH:mm
  const updateCurrentTime = () => {
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    setLastUpdatedTime(`${hh}:${mm}`)
  }

  // Load locators summary from database
  const loadLocators = useCallback(async () => {
    try {
      setError(null)
      const data = await getLocatorSummaries()
      setLocators(data)
      updateCurrentTime()
      return data
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar lokator')
      return []
    } finally {
      setLoadingLocators(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void loadLocators().then((rows) => {
      const current = searchParams.get('lokator')
      if ((!current || !rows.some((r) => r.id === current)) && rows.length > 0) {
        setSearchParams({ lokator: rows[0].id }, { replace: true })
      }
    })
  }, [loadLocators, searchParams, setSearchParams])

  // Load items for selected locator
  const loadItems = useCallback(async () => {
    if (!selectedId) {
      setItems([])
      return
    }
    setLoadingItems(true)
    try {
      const rows = await getItemsByLocator(selectedId)
      setItems(rows)
      setError(null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat item lokator')
    } finally {
      setLoadingItems(false)
    }
  }, [selectedId])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await Promise.all([loadLocators(), loadItems()])
  }

  // Filter locators based on search query
  const filteredLocators = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return locators
    return locators.filter(
      (loc) =>
        loc.code.toLowerCase().includes(q) ||
        (loc.description && loc.description.toLowerCase().includes(q))
    )
  }, [locators, searchQuery])

  // Filter items in the selected locator based on search query
  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return items
    return items.filter(
      (item) =>
        item.item_name.toLowerCase().includes(q) ||
        item.unique_id.toLowerCase().includes(q)
    )
  }, [items, searchQuery])

  // Aggregate stats across all locators
  const totalLocatorsCount = locators.length
  const totalItemCount = useMemo(
    () => locators.reduce((sum, loc) => sum + (loc.item_count || 0), 0),
    [locators]
  )
  const totalQuantitySum = useMemo(
    () => locators.reduce((sum, loc) => sum + (loc.total_qty || 0), 0),
    [locators]
  )

  // Selected locator total quantity
  const selectedTotalQty = useMemo(
    () => filteredItems.reduce((sum, item) => sum + (item.qty || 0), 0),
    [filteredItems]
  )

  // Delete locator
  const confirmDeleteLocator = async () => {
    if (!locatorToDelete) return
    setIsDeleting(true)
    setError(null)
    try {
      await adminDeleteLocator(locatorToDelete.id)
      notify(`Lokator ${locatorToDelete.code} dan seluruh itemnya berhasil dihapus.`)
      setLocatorToDelete(null)

      const remaining = await loadLocators()
      const next = remaining.find((l) => l.id !== locatorToDelete.id)
      if (next) {
        setSearchParams({ lokator: next.id }, { replace: true })
      } else {
        setSearchParams({}, { replace: true })
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus lokator')
    } finally {
      setIsDeleting(false)
    }
  }

  // Delete item
  const confirmDeleteItem = async () => {
    if (!itemToDelete) return
    setIsDeleting(true)
    setError(null)
    try {
      await softDeleteItem(itemToDelete.id)
      notify(`Item "${itemToDelete.item_name}" (${itemToDelete.unique_id}) berhasil dihapus.`)
      setItemToDelete(null)
      await Promise.all([loadItems(), loadLocators()])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus item')
    } finally {
      setIsDeleting(false)
    }
  }

  // Export to Excel
  const handleExportExcel = async () => {
    setIsExporting(true)
    try {
      if (selectedLocator) {
        await exportToExcel(selectedLocator.id, selectedLocator.code)
        notify(`File Excel untuk lokator ${selectedLocator.code} berhasil diunduh.`)
      } else {
        await exportToExcel()
        notify('File Excel semua lokator berhasil diunduh.')
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh file Excel.')
    } finally {
      setIsExporting(false)
    }
  }

  // Format time display
  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString)
      const hh = String(d.getHours()).padStart(2, '0')
      const mm = String(d.getMinutes()).padStart(2, '0')
      return `${hh}:${mm} WIB`
    } catch {
      return '-'
    }
  }

  return (
    <div className="min-h-screen bg-[#EEF2F6] p-4 md:p-6 lg:p-8">
      {/* Outer Card Container */}
      <div className="mx-auto max-w-7xl rounded-3xl bg-white p-5 md:p-7 shadow-sm border border-slate-200/90">
        {/* Top Header Bar */}
        <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between pb-6 border-b border-slate-100">
          {/* Left: Drawer Toggle Button & Branding */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openDrawer}
              title="Buka Menu Profil Admin"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm hover:bg-blue-700 active:scale-95 transition"
            >
              <span className="material-symbols-rounded text-2xl">tune</span>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 tracking-tight">Locator List</h1>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                  ADMIN
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">Panel Manajemen Lokator &amp; Inventaris Gudang</p>
            </div>
          </div>

          {/* Center: Search Bar */}
          <div className="relative w-full md:max-w-md">
            <span className="material-symbols-rounded absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-400 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari lokator, nama item, atau ID unik..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-10 pr-10 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <span className="material-symbols-rounded text-base">close</span>
              </button>
            )}
          </div>

          {/* Right: Unduh Excel Button */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting}
              className="flex h-11 items-center gap-2 rounded-xl bg-[#1E3A8A] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#1E40AF] active:scale-95 transition disabled:opacity-50"
            >
              <span className="material-symbols-rounded text-lg">table_view</span>
              <span>Unduh Excel (.xlsx)</span>
            </button>
          </div>
        </header>

        {/* Global Notifications */}
        {notice && (
          <div className="mt-4 rounded-xl bg-slate-900 p-3 text-xs font-semibold text-white shadow-md animate-fade-in flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
              <span className="material-symbols-rounded text-sm">close</span>
            </button>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700 animate-fade-in flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-rose-400 hover:text-rose-700">
              <span className="material-symbols-rounded text-sm">close</span>
            </button>
          </div>
        )}

        {/* Stat Cards Row */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {/* Card 1: Total Lokator */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4.5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Lokator</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{totalLocatorsCount}</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <span className="material-symbols-rounded text-2xl">folder</span>
            </div>
          </div>

          {/* Card 2: Total Jenis Item */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4.5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Jenis Item</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{totalItemCount}</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <span className="material-symbols-rounded text-2xl">inventory_2</span>
            </div>
          </div>

          {/* Card 3: Total Kuantitas */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4.5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Kuantitas</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {totalQuantitySum.toLocaleString('id-ID')}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <span className="material-symbols-rounded text-2xl">tag</span>
            </div>
          </div>

          {/* Card 4: Sinkronisasi */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4.5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-medium text-slate-500">Sinkronisasi</p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="text-sm font-bold text-slate-900">Aktif</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Update {lastUpdatedTime ? `${lastUpdatedTime} WIB` : 'Baru saja'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              title="Muat ulang data"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition active:scale-95 disabled:opacity-50"
            >
              <span className={`material-symbols-rounded text-2xl ${isRefreshing ? 'animate-spin' : ''}`}>
                sync
              </span>
            </button>
          </div>
        </section>

        {/* Main Content: Two-Column Section */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
          {/* Left Column: Daftar Lokator */}
          <aside className="lg:col-span-4 flex flex-col">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-800">Daftar Lokator</h2>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700">
                  {filteredLocators.length}
                </span>
              </div>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Lihat Semua
                </button>
              )}
            </div>

            {loadingLocators ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                <span className="material-symbols-rounded animate-spin text-3xl text-blue-600">
                  progress_activity
                </span>
                <p className="text-xs font-medium mt-2">Memuat lokator...</p>
              </div>
            ) : filteredLocators.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
                <span className="material-symbols-rounded text-3xl text-slate-300">folder_off</span>
                <p className="mt-1 text-xs font-semibold text-slate-600">Tidak ada lokator</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {filteredLocators.map((loc) => {
                  const isSelected = selectedLocator?.id === loc.id
                  return (
                    <div
                      key={loc.id}
                      onClick={() => setSearchParams({ lokator: loc.id })}
                      className={`group rounded-2xl border p-3.5 cursor-pointer transition-all ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/40 shadow-xs ring-1 ring-blue-500/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                              isSelected
                                ? 'border-blue-200 bg-blue-100/60 text-blue-700'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <span className="material-symbols-rounded text-xl">folder</span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono text-sm font-bold text-slate-900 tracking-tight">
                              {loc.code}
                            </p>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {loc.description || 'Tidak ada deskripsi'}
                            </p>
                          </div>
                        </div>

                        {/* Delete Lokator Action */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setLocatorToDelete(loc)
                          }}
                          title="Hapus lokator"
                          className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition opacity-70 group-hover:opacity-100"
                        >
                          <span className="material-symbols-rounded text-lg">delete</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-slate-100/80">
                        <span className="rounded-md bg-blue-100/70 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          {loc.item_count} item
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {loc.total_qty.toLocaleString('id-ID')} pcs
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          {/* Right Column: Table of Items in Selected Locator */}
          <main className="lg:col-span-8 flex flex-col">
            <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden flex flex-col h-full">
              {/* Table Top Header */}
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 bg-slate-50/40">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100/60">
                    <span className="material-symbols-rounded text-xl">folder_open</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        {selectedLocator ? selectedLocator.code : 'Pilih Lokator'}
                      </h2>
                      {selectedLocator && (
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                          {filteredItems.length} item
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-normal mt-0.5">
                      {selectedLocator
                        ? `Menampilkan seluruh item dari folder lokator ${selectedLocator.code}`
                        : 'Pilih salah satu folder lokator di sebelah kiri untuk melihat daftar itemnya'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Table Body / Content */}
              {!selectedLocator ? (
                <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                  <span className="material-symbols-rounded text-5xl text-slate-300">folder_open</span>
                  <p className="mt-3 text-sm font-bold text-slate-700">Pilih Lokator</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    Silakan klik salah satu lokator dari daftar di sebelah kiri untuk mengelola item di dalamnya.
                  </p>
                </div>
              ) : loadingItems ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                  <span className="material-symbols-rounded animate-spin text-3xl text-blue-600">
                    progress_activity
                  </span>
                  <p className="text-xs font-medium mt-2">Memuat item...</p>
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                  <span className="material-symbols-rounded text-4xl text-slate-300">inventory_2</span>
                  <p className="mt-2 text-sm font-bold text-slate-700">Belum Ada Item</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Lokator <span className="font-mono font-semibold">{selectedLocator.code}</span> belum memiliki data item.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold">
                        <th className="py-3 pl-4 pr-1 w-8"></th>
                        <th className="py-3 px-3">Lokator</th>
                        <th className="py-3 px-3">Nama Item</th>
                        <th className="py-3 px-3">ID Unik</th>
                        <th className="py-3 px-3">Kuantitas</th>
                        <th className="py-3 px-3">Waktu Scan</th>
                        <th className="py-3 pr-5 pl-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredItems.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                          {/* Col 1: Circle indicator */}
                          <td className="py-3 pl-4 pr-1">
                            <span className="block h-3.5 w-3.5 rounded-full border border-slate-300 bg-white" />
                          </td>

                          {/* Col 2: Lokator badge */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                              {selectedLocator.code}
                            </span>
                          </td>

                          {/* Col 3: Nama Item */}
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-slate-900">
                            {item.item_name}
                          </td>

                          {/* Col 4: ID Unik */}
                          <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                            {item.unique_id}
                          </td>

                          {/* Col 5: Kuantitas */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-block rounded-lg bg-blue-100/80 px-2.5 py-1 font-mono text-xs font-bold text-blue-700">
                              {item.qty.toLocaleString('id-ID')} pcs
                            </span>
                          </td>

                          {/* Col 6: Waktu Scan */}
                          <td className="py-3 px-3 whitespace-nowrap text-slate-600 text-xs">
                            {formatTime(item.created_at)}
                          </td>

                          {/* Col 7: Aksi Hapus */}
                          <td className="py-3 pr-5 pl-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition"
                            >
                              <span className="material-symbols-rounded text-base">delete</span>
                              <span>Hapus</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Table Footer */}
              {selectedLocator && filteredItems.length > 0 && (
                <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3.5 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">
                    Menampilkan {filteredItems.length} item
                  </span>
                  <span className="font-bold text-slate-900">
                    Total: {selectedTotalQty.toLocaleString('id-ID')} pcs
                  </span>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Delete Item Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200 animate-slide-up">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-base">
              <span className="material-symbols-rounded text-2xl">delete</span>
              <span>Hapus Item?</span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Apakah Anda yakin ingin menghapus item{' '}
              <strong className="text-slate-900">{itemToDelete.item_name}</strong>?
            </p>
            <div className="mt-2 rounded-xl bg-slate-50 p-2.5 font-mono text-[11px] text-slate-500 break-all border border-slate-200">
              ID: {itemToDelete.unique_id}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Item akan di-soft delete dan ID unik dapat digunakan kembali jika discan ulang.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="btn-secondary flex-1 !py-2 text-xs"
                disabled={isDeleting}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteItem()}
                className="btn-primary flex-1 !bg-rose-600 !border-rose-600 hover:!bg-rose-700 !py-2 text-xs"
                disabled={isDeleting}
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Item'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Locator Confirmation Modal */}
      {locatorToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200 animate-slide-up">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-base">
              <span className="material-symbols-rounded text-2xl">warning</span>
              <span>Hapus Lokator?</span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Lokator <strong className="font-mono text-slate-900">{locatorToDelete.code}</strong> dan{' '}
              <strong>seluruh {locatorToDelete.item_count} item di dalamnya</strong> akan dihapus sementara.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setLocatorToDelete(null)}
                className="btn-secondary flex-1 !py-2 text-xs"
                disabled={isDeleting}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteLocator()}
                className="btn-primary flex-1 !bg-rose-600 !border-rose-600 hover:!bg-rose-700 !py-2 text-xs"
                disabled={isDeleting}
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Lokator'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
