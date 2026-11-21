import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import {
  getLocatorSummaries,
  findItemByUniqueId,
  getLocatorByCode,
  type LocatorSummary,
} from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useToday } from '../hooks/useToday'
import { EXPIRED_LABEL } from '../lib/md'
import { exportToExcel } from '../lib/exportExcel'
import { parseScan, normaliseLocatorCode } from '../lib/parser'
import { AddLocatorModal } from '../components/AddLocatorModal'
import { PrintecLogo } from '../components/PrintecLogo'
import { ProfileButton } from '../components/ProfileDrawer'

export function HomePage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const isOnline = useOnlineStatus()
  const today = useToday()

  useEffect(() => {
    if (user?.isAdmin) {
      navigate('/admin', { replace: true })
    }
  }, [user, navigate])

  const [locators, setLocators] = useState<LocatorSummary[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportNotice, setExportNotice] = useState<string | null>(null)

  // Quick scanner dialog for search bar QR button
  const [isQuickScanOpen, setIsQuickScanOpen] = useState(false)
  const [quickScanError, setQuickScanError] = useState<string | null>(null)
  const quickScannerRef = useRef<Html5Qrcode | null>(null)

  const loadData = useCallback(async () => {
    try {
      setError(null)
      const data = await getLocatorSummaries()
      setLocators(data)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal memuat daftar lokator')
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData, today])

  const handleRefresh = () => {
    setIsRefreshing(true)
    loadData()
  }

  // Filter locators based on searchQuery
  const filteredLocators = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return locators
    return locators.filter(
      (loc) =>
        loc.code.toLowerCase().includes(q) ||
        (loc.description && loc.description.toLowerCase().includes(q)) ||
        (loc.last_item_name && loc.last_item_name.toLowerCase().includes(q))
    )
  }, [locators, searchQuery])

  // Handle Excel Export
  const handleExport = async () => {
    setIsExporting(true)
    setExportNotice(null)
    try {
      await exportToExcel()
      setExportNotice('File Excel berhasil diunduh.')
      setTimeout(() => setExportNotice(null), 4000)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setExportNotice(err?.message || 'Gagal mengekspor data.')
      setTimeout(() => setExportNotice(null), 4000)
    } finally {
      setIsExporting(false)
    }
  }

  // Quick Scan handler from search QR button
  const handleQuickScan = async (rawCode: string) => {
    const trimmed = rawCode.trim()
    setQuickScanError(null)

    // Check if it's an item scan string: {item_name}.{qty}.{unique_id}
    const itemParse = parseScan(trimmed)
    if (itemParse.ok) {
      const found = await findItemByUniqueId(itemParse.value.unique_id)
      if (found && found.locator_id) {
        closeQuickScan()
        navigate(`/lokator/${found.locator_id}`)
        return
      } else {
        setQuickScanError(
          `Item "${itemParse.value.item_name}" (${itemParse.value.unique_id}) belum terdaftar di lokator manapun.`
        )
        return
      }
    }

    // Otherwise check if it's a locator code
    const { code: normCode } = normaliseLocatorCode(trimmed)
    const foundLoc = await getLocatorByCode(normCode)
    if (foundLoc) {
      closeQuickScan()
      navigate(`/lokator/${foundLoc.id}`)
      return
    }

    setQuickScanError(`Lokator "${trimmed}" tidak ditemukan.`)
  }

  const openQuickScan = async () => {
    setIsQuickScanOpen(true)
    setQuickScanError(null)

    setTimeout(async () => {
      try {
        if (quickScannerRef.current) {
          try {
            if (quickScannerRef.current.isScanning) {
              await quickScannerRef.current.stop()
            }
            quickScannerRef.current.clear()
          } catch {}
          quickScannerRef.current = null
        }

        const scanner = new Html5Qrcode('quick-search-viewfinder')
        quickScannerRef.current = scanner
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            handleQuickScan(decodedText)
          },
          () => {}
        )
      } catch (err) {
        console.error('Quick scanner error:', err)
        setQuickScanError('Kamera tidak dapat diakses')
      }
    }, 50)
  }

  const closeQuickScan = async () => {
    if (quickScannerRef.current) {
      try {
        if (quickScannerRef.current.isScanning) {
          await quickScannerRef.current.stop()
        }
        quickScannerRef.current.clear()
      } catch (err) {
        console.error(err)
      } finally {
        quickScannerRef.current = null
        setIsQuickScanOpen(false)
      }
    } else {
      setIsQuickScanOpen(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-subtle pb-28">
      {/* Top App Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-white/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-2.5">
          <PrintecLogo className="w-9 h-9 !rounded-xl" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-ink">Locator List</h1>
              {/* Real Online connectivity dot */}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  isOnline
                    ? 'bg-success-light text-success'
                    : 'bg-danger-light text-danger'
                }`}
                title={isOnline ? 'Terhubung ke server' : 'Koneksi terputus'}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isOnline ? 'bg-success' : 'bg-danger animate-ping'
                  }`}
                />
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="text-[11px] text-ink-secondary">
              {user?.name ?? 'Printec Warehouse'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Ekspor Excel Button */}
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            title="Ekspor Excel Semua Lokator"
            className="flex h-10 items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-xs font-semibold text-ink shadow-xs hover:bg-surface-muted active:scale-95 disabled:opacity-50"
          >
            <span className="material-symbols-rounded text-lg text-success">
              table_view
            </span>
            <span className="hidden sm:inline">Ekspor</span>
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Muat ulang"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink-secondary hover:bg-surface-muted active:scale-95"
          >
            <span
              className={`material-symbols-rounded text-xl ${
                isRefreshing ? 'animate-spin text-primary-600' : ''
              }`}
            >
              refresh
            </span>
          </button>

          {/* Admin panel (admin role only) */}
          {user?.isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              title="Admin Database"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-200 bg-primary-50 text-primary-700 active:scale-95"
            >
              <span className="material-symbols-rounded text-xl">
                admin_panel_settings
              </span>
            </button>
          )}

          <ProfileButton />

          {/* Logout / Keluar Button */}
          <button
            type="button"
            onClick={() => signOut()}
            title="Keluar / Ganti Akun"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink-secondary hover:text-danger active:scale-95"
          >
            <span className="material-symbols-rounded text-xl">logout</span>
          </button>
        </div>
      </header>

      {/* Export notification toast */}
      {exportNotice && (
        <div className="mx-4 mt-3 rounded-xl bg-ink p-3 text-xs font-medium text-white shadow-lg flex items-center justify-between animate-fade-in">
          <span>{exportNotice}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="text-ink-muted hover:text-white"
          >
            <span className="material-symbols-rounded text-sm">close</span>
          </button>
        </div>
      )}

      {/* Search Bar with Quick-QR scanner */}
      <section className="px-4 pt-4">
        <div className="relative flex items-center">
          <span className="material-symbols-rounded absolute left-3.5 text-xl text-ink-muted pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                e.preventDefault()
                handleQuickScan(searchQuery)
              }
            }}
            placeholder="Cari lokator, nama item (Enter untuk scan)..."
            className="input-field pl-10 pr-12 font-medium"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-11 p-1 text-ink-muted hover:text-ink"
            >
              <span className="material-symbols-rounded text-lg">cancel</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={openQuickScan}
            title="Scan QR lokator/item untuk langsung membuka"
            className="absolute right-2 rounded-lg p-2 text-ink-secondary hover:text-primary-600 active:scale-95"
          >
            <span className="material-symbols-rounded text-2xl">qr_code_scanner</span>
          </button>
        </div>
      </section>

      {/* Quick Scan Modal for Search */}
      {isQuickScanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl flex flex-col items-center">
            <div className="flex w-full items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="material-symbols-rounded text-primary-600 text-xl">
                  qr_code_scanner
                </span>
                <h3 className="text-sm font-bold text-ink">Scan Lokator atau Item</h3>
              </div>
              <button
                type="button"
                onClick={closeQuickScan}
                className="rounded-full p-1 text-ink-muted hover:bg-surface-muted"
              >
                <span className="material-symbols-rounded text-xl">close</span>
              </button>
            </div>

            <div className="mt-4 w-full overflow-hidden rounded-2xl bg-black relative">
              <div id="quick-search-viewfinder" className="w-full min-h-[220px]" />
            </div>

            {quickScanError && (
              <p className="mt-3 text-xs text-danger text-center font-medium">
                {quickScanError}
              </p>
            )}

            <p className="mt-3 text-[11px] text-ink-muted text-center">
              Scan barcode/QR lokator atau label item untuk langsung membuka lokator terkait.
            </p>
          </div>
        </div>
      )}

      {/* Main Content: Locator List */}
      <main className="px-4 pt-4 flex-1">
        <div className="flex items-center justify-between pb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Daftar Lokator ({filteredLocators.length})
          </h2>
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
              progress_activity
            </span>
            <p className="mt-3 text-xs font-semibold text-ink-secondary">
              Memuat daftar lokator...
            </p>
          </div>
        )}

        {/* Error state */}
        {error && !isLoading && (
          <div className="rounded-2xl border border-danger/20 bg-danger-light p-4 text-center">
            <span className="material-symbols-rounded text-3xl text-danger">
              error
            </span>
            <p className="mt-1 text-xs font-semibold text-danger">{error}</p>
            <button
              type="button"
              onClick={handleRefresh}
              className="mt-3 inline-flex items-center gap-1 rounded-xl bg-danger px-3 py-1.5 text-xs font-semibold text-white"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Empty state (real) */}
        {!isLoading && !error && filteredLocators.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted">
              <span className="material-symbols-rounded text-3xl">folder_off</span>
            </div>
            <h3 className="mt-4 text-sm font-bold text-ink">
              {searchQuery ? 'Tidak Ada Lokator Ditemukan' : 'Belum Ada Lokator'}
            </h3>
            <p className="mt-1 max-w-xs text-xs text-ink-secondary">
              {searchQuery
                ? `Tidak ada lokator atau item yang cocok dengan "${searchQuery}".`
                : 'Mulai dengan menambahkan lokator rak pertama menggunakan tombol di bawah.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="btn-primary mt-5"
              >
                <span className="material-symbols-rounded text-base">add</span>
                Tambah Lokator Sekarang
              </button>
            )}
          </div>
        )}

        {/* Locator Cards */}
        {!isLoading && !error && filteredLocators.length > 0 && (
          <div className="space-y-3">
            {filteredLocators.map((loc) => {
              const hasExpired = loc.expired_count > 0
              return (
                <div
                  key={loc.id}
                  onClick={() => navigate(`/lokator/${loc.id}`)}
                  className={`card p-4 transition-all hover:shadow-card-hover active:scale-[0.99] cursor-pointer border ${
                    hasExpired
                      ? '!bg-red-50 !border-red-300'
                      : 'border-border'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          hasExpired
                            ? 'bg-red-100 text-red-700'
                            : 'bg-primary-50 text-primary-700'
                        }`}
                      >
                        <span className="material-symbols-rounded text-2xl">
                          folder
                        </span>
                      </div>
                      <div>
                        <h3 className="font-mono text-base font-bold text-ink tracking-tight">
                          {loc.code}
                        </h3>
                        {loc.description ? (
                          <p className="text-xs text-ink-secondary line-clamp-1">
                            {loc.description}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <span className="material-symbols-rounded text-ink-muted text-xl">
                      chevron_right
                    </span>
                  </div>

                  {(hasExpired || loc.manual_count > 0) && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {hasExpired && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                          <span className="material-symbols-rounded text-sm">
                            event_busy
                          </span>
                          {EXPIRED_LABEL} ({loc.expired_count})
                        </span>
                      )}
                      {loc.manual_count > 0 && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          {loc.manual_count} manual
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-ink">
                        <span className="material-symbols-rounded text-sm text-ink-muted">
                          inventory_2
                        </span>
                        {loc.item_count} item
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary-700">
                        <span className="material-symbols-rounded text-sm text-primary-400">
                          tag
                        </span>
                        Qty: {loc.total_qty}
                      </span>
                    </div>

                    {loc.last_item_name && (
                      <span className="text-[11px] text-ink-muted truncate max-w-[140px]">
                        Terakhir: {loc.last_item_name}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* Floating Action Button (+ Tambah) */}
      <div className="fixed bottom-6 right-6 z-20">
        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          className="flex h-14 items-center gap-2 rounded-2xl bg-primary-600 px-5 text-sm font-bold text-white shadow-fab transition-transform active:scale-95"
        >
          <span className="material-symbols-rounded text-2xl">add</span>
          <span>Tambah Lokator</span>
        </button>
      </div>

      {/* Add Locator Bottom Sheet */}
      <AddLocatorModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={() => loadData()}
      />
    </div>
  )
}
