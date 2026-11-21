import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  adminDeleteLocator,
  getAllItems,
  getItemsByLocator,
  getLocatorSummaries,
  softDeleteItem,
  softDeleteItems,
  type Item,
  type LocatorSummary,
} from '../lib/api'
import { exportToExcel } from '../lib/exportExcel'

// MD cutoff date stored in localStorage. Items with a MMDD date suffix in
// their name that falls ON OR BEFORE this date are flagged as expired.
// Items without any MMDD suffix are always considered "aman" (safe).
const MD_DATE_KEY = 'printec_md_cutoff_date_v1'

/** Extract MMDD date suffix from an item name, e.g. "JJN62-4B10 1103" → Date(currentYear, 10, 3) */
function extractItemDate(itemName: string): Date | null {
  const m = itemName.match(/\b(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/)
  if (!m) return null
  const month = parseInt(m[1], 10) // 1-based
  const day   = parseInt(m[2], 10)
  const year  = new Date().getFullYear()
  return new Date(year, month - 1, day)
}

export function AdminPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  // Data states
  const [locators, setLocators] = useState<LocatorSummary[]>([])
  const [allItems, setAllItems] = useState<(Item & { locators: { code: string } | null })[]>([])
  const [locatorItems, setLocatorItems] = useState<Item[]>([])
  const [loadingLocators, setLoadingLocators] = useState(true)
  const [loadingItems, setLoadingItems] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [lastSyncTime, setLastSyncTime] = useState<string>('')
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())

  // MD cutoff date — a single ISO date string "YYYY-MM-DD".
  // Any item whose MMDD suffix date <= mdCutoffDate is flagged expired.
  const [mdCutoffDate, setMdCutoffDate] = useState<string>(() => {
    return localStorage.getItem(MD_DATE_KEY) ?? ''
  })
  const [mdFormDate, setMdFormDate] = useState<string>('')
  const [isMDListOpen, setIsMDListOpen] = useState(false)

  // UI Drawer & Modals state
  const [isAccountDrawerOpen, setIsAccountDrawerOpen] = useState(false)
  const [isInsertMDModalOpen, setIsInsertMDModalOpen] = useState(false)
  const [toast, setToast] = useState<{ title: string; desc: string } | null>(null)

  // Confirmation Modals
  const [pendingConfirm, setPendingConfirm] = useState<{
    type: 'deleteLocator' | 'deleteItem' | 'bulkDelete' | 'logout'
    targetId?: string
    targetName?: string
    count?: number
  } | null>(null)

  // Selected locator from URL param
  const activeLocatorId = searchParams.get('lokator')
  const activeLocator = useMemo(
    () => locators.find((l) => l.id === activeLocatorId) ?? null,
    [locators, activeLocatorId]
  )

  const showToast = useCallback((title: string, desc: string) => {
    setToast({ title, desc })
  }, [])

  const hideToast = useCallback(() => {
    setToast(null)
  }, [])

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = window.setTimeout(() => setToast(null), 4000)
      return () => window.clearTimeout(timer)
    }
  }, [toast])

  // Persist MD cutoff date to localStorage whenever it changes
  useEffect(() => {
    if (mdCutoffDate) {
      localStorage.setItem(MD_DATE_KEY, mdCutoffDate)
    } else {
      localStorage.removeItem(MD_DATE_KEY)
    }
  }, [mdCutoffDate])

  // Update current sync time (HH:mm WIB)
  const updateSyncTimestamp = () => {
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    setLastSyncTime(`${hh}:${mm} WIB`)
  }

  // Load all locators & all items
  const loadData = useCallback(async () => {
    try {
      const [locSummary, allItemsData] = await Promise.all([
        getLocatorSummaries(),
        getAllItems(),
      ])
      setLocators(locSummary)
      setAllItems(allItemsData)
      updateSyncTimestamp()
    } catch (err: unknown) {
      console.error('Gagal memuat data:', err)
      showToast('Gagal Memuat Data', err instanceof Error ? err.message : 'Koneksi ke database bermasalah.')
    } finally {
      setLoadingLocators(false)
    }
  }, [showToast])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Load items for active locator
  const loadActiveLocatorItems = useCallback(async () => {
    if (!activeLocatorId) {
      setLocatorItems([])
      return
    }
    setLoadingItems(true)
    try {
      const rows = await getItemsByLocator(activeLocatorId)
      setLocatorItems(rows)
    } catch (err: unknown) {
      console.error('Gagal memuat item lokator:', err)
      showToast('Gagal Memuat Item', err instanceof Error ? err.message : 'Koneksi ke database bermasalah.')
    } finally {
      setLoadingItems(false)
    }
  }, [activeLocatorId, showToast])

  useEffect(() => {
    void loadActiveLocatorItems()
    setSelectedItemIds(new Set())
  }, [loadActiveLocatorItems])

  // Helper: check if item has expired (MD)
  // Rule: item must have a MMDD suffix in its name AND that date must be on or
  // before the mdCutoffDate. Items with NO suffix are always "aman" (safe).
  const checkIsExpired = useCallback(
    (item: { item_name: string }) => {
      if (!mdCutoffDate) return false
      const itemDate = extractItemDate(item.item_name)
      if (!itemDate) return false // no date suffix → safe
      // Compare item's MMDD date vs cutoff
      const cutoff = new Date(mdCutoffDate + 'T23:59:59')
      return itemDate.getTime() <= cutoff.getTime()
    },
    [mdCutoffDate]
  )

  // Helper: check if item is manual input
  const checkIsManual = useCallback((item: { unique_id: string; item_name: string }) => {
    return (
      item.unique_id.toUpperCase().startsWith('MANUAL-') ||
      item.unique_id.toUpperCase().startsWith('-VACUM') ||
      item.item_name.toLowerCase().includes('manual')
    )
  }, [])

  // Filter locators based on search query
  const filteredLocators = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return locators

    return locators.filter((loc) => {
      const matchCode = loc.code.toLowerCase().includes(q)
      const matchDesc = loc.description ? loc.description.toLowerCase().includes(q) : false
      // Also match if any item inside this locator matches
      const matchItems = allItems.some(
        (it) =>
          it.locator_id === loc.id &&
          (it.item_name.toLowerCase().includes(q) || it.unique_id.toLowerCase().includes(q))
      )
      return matchCode || matchDesc || matchItems
    })
  }, [locators, searchQuery, allItems])

  // Filter items in active locator based on search query
  const filteredActiveItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return locatorItems
    return locatorItems.filter(
      (it) =>
        it.item_name.toLowerCase().includes(q) ||
        it.unique_id.toLowerCase().includes(q) ||
        (activeLocator?.code && activeLocator.code.toLowerCase().includes(q))
    )
  }, [locatorItems, searchQuery, activeLocator])

  // Stats calculation across ALL items
  const statsSummary = useMemo(() => {
    const totalQty = allItems.reduce((sum, it) => sum + (it.qty || 0), 0)
    const expiredCount = allItems.filter(checkIsExpired).length
    const manualCount = allItems.filter(checkIsManual).length
    return {
      totalLocators: locators.length,
      totalItems: allItems.length,
      totalQty,
      expiredCount,
      manualCount,
    }
  }, [locators, allItems, checkIsExpired, checkIsManual])

  // Locator stats helper (items count, total qty, expired count, manual count for a given locator)
  const getLocatorStats = useCallback(
    (locId: string) => {
      const locItems = allItems.filter((i) => i.locator_id === locId)
      const totalQty = locItems.reduce((sum, i) => sum + (i.qty || 0), 0)
      const expiredCount = locItems.filter(checkIsExpired).length
      const manualCount = locItems.filter(checkIsManual).length
      return {
        count: locItems.length,
        totalQty,
        expiredCount,
        manualCount,
      }
    },
    [allItems, checkIsExpired, checkIsManual]
  )

  // Format numbers e.g. 4.550
  const formatNumber = (num: number) => {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  }

  // Format time e.g. 13:30 WIB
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

  // Navigation handlers
  const handleSelectLocator = (id: string | null) => {
    if (id) {
      setSearchParams({ lokator: id })
    } else {
      setSearchParams({})
    }
    setSelectedItemIds(new Set())
  }

  // Selection handlers
  const handleToggleSelectItem = (id: string, checked: boolean) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = new Set(filteredActiveItems.map((i) => i.id))
      setSelectedItemIds(allIds)
    } else {
      setSelectedItemIds(new Set())
    }
  }

  // Actions: Delete Locator
  const promptDeleteLocator = (locatorId: string, locatorCode: string) => {
    setPendingConfirm({
      type: 'deleteLocator',
      targetId: locatorId,
      targetName: locatorCode,
    })
  }

  // Actions: Delete Item
  const promptDeleteItem = (itemId: string, itemName: string) => {
    setPendingConfirm({
      type: 'deleteItem',
      targetId: itemId,
      targetName: itemName,
    })
  }

  // Actions: Bulk Delete
  const promptBulkDelete = () => {
    if (selectedItemIds.size === 0) return
    setPendingConfirm({
      type: 'bulkDelete',
      count: selectedItemIds.size,
    })
  }

  // Actions: Logout
  const promptLogout = () => {
    setPendingConfirm({ type: 'logout' })
  }

  // Execute confirmed modal action
  const executePendingAction = async () => {
    if (!pendingConfirm) return
    const { type, targetId, targetName, count } = pendingConfirm
    setPendingConfirm(null)

    try {
      if (type === 'deleteLocator' && targetId) {
        await adminDeleteLocator(targetId)
        showToast('Lokator Dihapus', `Folder lokator ${targetName ?? ''} berhasil dihapus.`)
        if (activeLocatorId === targetId) {
          handleSelectLocator(null)
        }
        await loadData()
      } else if (type === 'deleteItem' && targetId) {
        await softDeleteItem(targetId)
        showToast('Item Dihapus', `Item "${targetName ?? ''}" berhasil dihapus.`)
        await Promise.all([loadData(), loadActiveLocatorItems()])
        setSelectedItemIds((prev) => {
          const next = new Set(prev)
          next.delete(targetId)
          return next
        })
      } else if (type === 'bulkDelete') {
        const ids = Array.from(selectedItemIds)
        await softDeleteItems(ids)
        showToast('Item Dihapus', `${count ?? ids.length} item berhasil dihapus.`)
        setSelectedItemIds(new Set())
        await Promise.all([loadData(), loadActiveLocatorItems()])
      } else if (type === 'logout') {
        await signOut()
        navigate('/masuk')
      }
    } catch (err: unknown) {
      showToast('Gagal Menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan sistem.')
    }
  }

  // Export to Excel: All items across all locators
  const handleExportExcel = async () => {
    setIsExporting(true)
    try {
      await exportToExcel()
      showToast(
        'Excel Berhasil Diunduh',
        `Berhasil mengekspor ${locators.length} lokator dan ${allItems.length} item.`
      )
    } catch (err: unknown) {
      showToast('Gagal Mengunduh Excel', err instanceof Error ? err.message : 'Gagal menyiapkan data Excel.')
    } finally {
      setIsExporting(false)
    }
  }

  // Handle Save MD cutoff date
  const handleSaveMDDate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!mdFormDate) return
    setMdCutoffDate(mdFormDate)
    setMdFormDate('')
    showToast(
      'Tanggal MD Disimpan',
      `Semua item dengan tanggal material ≤ ${mdFormDate} akan ditandai expired.`
    )
  }

  // Clear MD cutoff date
  const handleClearMDDate = () => {
    setMdCutoffDate('')
    showToast('MD Direset', 'Semua item kini dianggap aman (tidak ada aturan MD aktif).')
  }

  // Compute list of all items that are currently expired (for the collapsible list)
  const expiredItemsList = useMemo(() => {
    return allItems
      .filter(checkIsExpired)
      .map((it) => ({
        id: it.id,
        item_name: it.item_name,
        locatorCode: it.locators?.code ?? '-',
        itemDate: extractItemDate(it.item_name),
      }))
  }, [allItems, checkIsExpired])

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : 'A'

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-row">
      {/* ─────────────────────────────────────────────────────────── */}
      {/* LEFT PERSISTENT SIDEBAR                                    */}
      {/* ─────────────────────────────────────────────────────────── */}
      <aside className="w-64 shrink-0 bg-white border-r border-slate-200 min-h-screen flex flex-col justify-between sticky top-0 z-30 shadow-sm">
        {/* Top Brand & Navigation */}
        <div className="flex flex-col">
          {/* Brand */}
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-2xl">qr_code_scanner</span>
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base text-slate-900 tracking-tight truncate">Locator List</h1>
              <p className="text-xs text-slate-500 truncate font-medium">Printec Locator System</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav aria-label="Navigasi Admin" className="p-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectLocator(null)}
              className="min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold bg-[#DBEAFE] text-[#1E3A8A] transition-colors text-left"
            >
              <span
                className="material-symbols-outlined text-xl text-[#1E3A8A]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                database
              </span>
              <span>Admin Database</span>
            </button>

            {/* Insert MD Navigation Item */}
            <button
              type="button"
              onClick={() => setIsInsertMDModalOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors text-left"
            >
              <span className="material-symbols-outlined text-xl text-amber-600">event_busy</span>
              <div className="flex items-center justify-between w-full">
                <span>Insert MD</span>
                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                  {statsSummary.expiredCount}
                </span>
              </div>
            </button>

            <Link
              to="/admin/pengguna"
              className="min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <span className="material-symbols-outlined text-xl text-slate-500">group</span>
              <span>Kelola Pengguna</span>
            </Link>
          </nav>
        </div>

        {/* Bottom-Left Account Drawer + Profile Trigger */}
        <div className="p-3 border-t border-slate-100 flex flex-col gap-2 relative">
          {/* Account Drawer Popup */}
          {isAccountDrawerOpen && (
            <div
              id="account-drawer"
              role="region"
              aria-label="Keterangan Akun dan Keluar"
              className="absolute bottom-16 left-3 right-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-xl flex flex-col gap-3.5 z-40 animate-slide-up"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-500">Profil Pengguna</span>
                <button
                  type="button"
                  onClick={() => setIsAccountDrawerOpen(false)}
                  aria-label="Tutup panel akun"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center font-bold text-lg shrink-0">
                  {userInitial}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 truncate">{user?.name || 'Dani'}</p>
                  <p className="font-mono text-xs text-slate-500 truncate">{user?.nik || 'MG057'}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-bold text-[11px] uppercase tracking-wide">
                  ADMIN
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  Disetujui
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountDrawerOpen(false)
                    promptLogout()
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl text-red-600 hover:bg-red-50 font-bold text-sm flex items-center gap-2.5 transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">logout</span>
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          )}

          {/* Bottom-Left Profile Icon Trigger */}
          <button
            id="profile-trigger-btn"
            type="button"
            onClick={() => setIsAccountDrawerOpen((prev) => !prev)}
            aria-expanded={isAccountDrawerOpen}
            aria-controls="account-drawer"
            className="w-full min-h-[48px] p-2 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 flex items-center justify-between gap-2.5 transition-all text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center shrink-0 shadow-sm">
                <span className="material-symbols-outlined text-lg">person</span>
              </div>
              <div className="text-left min-w-0">
                <p className="font-bold text-xs text-slate-900 truncate leading-snug">
                  {user?.name || 'Dani'}
                </p>
                <p className="font-mono text-[10px] text-slate-500 truncate leading-none">
                  {user?.nik || 'MG057'} • ADMIN
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-lg text-slate-400 shrink-0">
              {isAccountDrawerOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>
      </aside>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MAIN CONTENT WORKSPACE                                      */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Sticky Header Bar */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-xs">
          <div className="px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">Admin Database</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold">
                  Gudang Utama
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-medium">
                Kelola seluruh lokator, verifikasi item terscan, dan ekspor laporan
              </p>
            </div>

            <div className="flex items-center gap-3 flex-1 justify-end max-w-xl">
              {/* Search Bar */}
              <div className="w-full relative">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-400 pointer-events-none">
                  search
                </span>
                <input
                  id="admin-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari lokator, nama item, atau ID unik..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>

              {/* Unduh Excel (.xlsx) button */}
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExporting}
                className="min-h-[44px] px-5 bg-[#1E3A8A] text-white rounded-xl text-sm font-semibold flex items-center gap-2 hover:bg-blue-800 active:scale-95 transition shadow-sm shrink-0 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-lg">table_view</span>
                <span>{isExporting ? 'Mengunduh...' : 'Unduh Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Body */}
        <main className="p-6 flex flex-col gap-6">
          {/* Toast Notification Banner */}
          {toast && (
            <div
              id="admin-toast"
              className="p-4 bg-emerald-50 text-emerald-900 rounded-2xl border border-emerald-200 flex items-center justify-between gap-4 shadow-sm animate-fade-in"
            >
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-2xl text-emerald-600">check_circle</span>
                <div>
                  <p className="font-bold text-sm text-emerald-900">{toast.title}</p>
                  <p className="text-xs text-emerald-700">{toast.desc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={hideToast}
                aria-label="Tutup notifikasi"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-700 hover:bg-emerald-100 transition"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────── */}
          {/* SUMMARY METRICS STRIP (5 Dedicated Cards)                   */}
          {/* ─────────────────────────────────────────────────────────── */}
          <section aria-label="Ringkasan Gudang" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {/* Total Lokator */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">Total Lokator</p>
                <p className="text-2xl font-bold text-[#1E3A8A] font-mono mt-1">
                  {statsSummary.totalLocators}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">folder</span>
              </div>
            </div>

            {/* Total Item */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">Total Jenis Item</p>
                <p className="text-2xl font-bold text-slate-900 font-mono mt-1">
                  {statsSummary.totalItems}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">inventory_2</span>
              </div>
            </div>

            {/* Total Kuantitas */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">Total Kuantitas</p>
                <p className="text-2xl font-bold text-slate-900 font-mono mt-1">
                  {formatNumber(statsSummary.totalQty)}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">tag</span>
              </div>
            </div>

            {/* Dedicated Card: MD (Material Expired Date) */}
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-800">MD (Expired)</p>
                <p className="text-2xl font-bold text-amber-900 font-mono mt-1">
                  {statsSummary.expiredCount}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <span className="material-symbols-outlined text-xl">event_busy</span>
              </div>
            </div>

            {/* Dedicated Card: Sinkronisasi / Input Manual */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs col-span-2 sm:col-span-1">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">Input Manual</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <p className="text-2xl font-bold text-slate-900 font-mono">{statsSummary.manualCount}</p>
                  {lastSyncTime && (
                    <span className="text-[10px] text-slate-400 font-mono">({lastSyncTime})</span>
                  )}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">edit_note</span>
              </div>
            </div>
          </section>

          {/* ─────────────────────────────────────────────────────────── */}
          {/* STATE 1: INITIAL GRID VIEW OF LOCATOR CARDS                 */}
          {/* ─────────────────────────────────────────────────────────── */}
          {!activeLocatorId && (
            <section id="locator-grid-section" aria-label="Grid Folder Lokator" className="flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <h3 className="font-bold text-base text-slate-900">Semua Folder Lokator</h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold font-mono">
                    {filteredLocators.length} lokator
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Klik salah satu kotak lokator untuk melihat detail item &amp; status expired
                </p>
              </div>

              {loadingLocators ? (
                <div className="py-20 text-center">
                  <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-600 border-r-transparent"></div>
                  <p className="text-sm text-slate-500 mt-2 font-medium">Memuat daftar lokator...</p>
                </div>
              ) : filteredLocators.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs">
                  <span className="material-symbols-outlined text-4xl text-slate-400 mb-2">folder_off</span>
                  <p className="font-bold text-base text-slate-900">Tidak ada lokator ditemukan</p>
                  <p className="text-sm text-slate-500 mt-1">
                    Ubah kata kunci pencarian atau periksa kembali database.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                  {filteredLocators.map((loc) => {
                    const stats = getLocatorStats(loc.id)
                    return (
                      <article
                        key={loc.id}
                        onClick={() => handleSelectLocator(loc.id)}
                        className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-blue-500 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4 group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center shrink-0 group-hover:bg-[#1E3A8A] group-hover:text-white transition-colors">
                              <span className="material-symbols-outlined text-2xl">folder</span>
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-mono font-bold text-base text-[#1E3A8A] truncate">
                                {loc.code}
                              </h4>
                              <p className="text-xs text-slate-500 mt-0.5 truncate font-medium">
                                {loc.description || 'Rak Komponen Standard'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Hapus lokator ${loc.code}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              promptDeleteLocator(loc.id, loc.code)
                            }}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0"
                            title="Hapus Lokator"
                          >
                            <span className="material-symbols-outlined text-lg">delete</span>
                          </button>
                        </div>

                        {/* Status Badges: MD & Input Manual */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stats.expiredCount > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-xs flex items-center gap-1">
                              <span className="material-symbols-outlined text-sm">event_busy</span>
                              {stats.expiredCount} MD
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-xs">
                              Aman (0 MD)
                            </span>
                          )}
                          {stats.manualCount > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs flex items-center gap-1">
                              <span className="material-symbols-outlined text-sm">edit_note</span>
                              {stats.manualCount} manual
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 font-semibold text-xs font-mono">
                              {stats.count} item
                            </span>
                            <span className="font-mono text-xs text-slate-600 font-semibold">
                              {formatNumber(stats.totalQty)} pcs
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#1E3A8A] flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                            Buka
                            <span className="material-symbols-outlined text-base">chevron_right</span>
                          </span>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* ─────────────────────────────────────────────────────────── */}
          {/* STATE 2: SPLIT MASTER-DETAIL VIEW                           */}
          {/* ─────────────────────────────────────────────────────────── */}
          {activeLocatorId && activeLocator && (
            <section id="split-detail-section" aria-label="Detail Lokator dan Item" className="grid grid-cols-12 gap-6 items-start">
              {/* Left Column: Locator List (col-span-4) */}
              <div className="col-span-12 lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col shadow-xs">
                <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-slate-900">Daftar Lokator</h3>
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-mono font-semibold">
                      {locators.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectLocator(null)}
                    className="text-xs font-bold text-[#1E3A8A] hover:underline flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">grid_view</span>
                    <span>Tampilan Grid</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto">
                  {filteredLocators.map((loc) => {
                    const stats = getLocatorStats(loc.id)
                    const isActive = activeLocatorId === loc.id
                    return (
                      <div
                        key={loc.id}
                        onClick={() => handleSelectLocator(loc.id)}
                        className={`p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer ${isActive
                            ? 'bg-[#1E3A8A] text-white shadow-xs'
                            : 'hover:bg-slate-50 text-slate-900'
                          }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-600'
                              }`}
                          >
                            <span className="material-symbols-outlined text-xl">
                              {isActive ? 'folder_open' : 'folder'}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-sm block truncate">
                              {loc.code}
                            </span>
                            <p
                              className={`text-xs truncate font-medium mt-0.5 ${isActive ? 'text-blue-100' : 'text-slate-500'
                                }`}
                            >
                              {loc.description || 'Rak Komponen Standard'}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold ${isActive
                                    ? 'bg-white/25 text-white'
                                    : 'bg-blue-50 text-blue-800'
                                  }`}
                              >
                                {stats.count} item
                              </span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${isActive ? 'text-blue-100' : 'text-slate-500'
                                  }`}
                              >
                                {formatNumber(stats.totalQty)} pcs
                              </span>
                              {stats.expiredCount > 0 && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${isActive
                                      ? 'bg-amber-400 text-amber-950'
                                      : 'bg-amber-100 text-amber-800'
                                    }`}
                                >
                                  {stats.expiredCount} MD
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-label={`Hapus lokator ${loc.code}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            promptDeleteLocator(loc.id, loc.code)
                          }}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center transition shrink-0 ${isActive
                              ? 'text-white/70 hover:text-white hover:bg-white/20'
                              : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                            }`}
                          title="Hapus Lokator"
                        >
                          <span className="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Right Column: Items Data Table (col-span-8) */}
              <div className="col-span-12 lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col shadow-xs">
                {/* Detail Header Bar */}
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/30 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-2xl">folder_open</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-mono font-bold text-lg text-[#1E3A8A] truncate">
                          {activeLocator.code}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-mono text-xs font-semibold">
                          {filteredActiveItems.length} item
                        </span>
                        {filteredActiveItems.filter(checkIsExpired).length > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-xs">
                            {filteredActiveItems.filter(checkIsExpired).length} MD
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate font-medium mt-0.5">
                        Menampilkan seluruh item dari folder lokator {activeLocator.code}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Bulk Delete Button */}
                    {selectedItemIds.size > 0 && (
                      <button
                        type="button"
                        onClick={promptBulkDelete}
                        className="min-h-[38px] px-3.5 bg-red-100 text-red-800 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-red-600 hover:text-white transition shadow-xs"
                      >
                        <span className="material-symbols-outlined text-base">delete_sweep</span>
                        <span>Hapus ({selectedItemIds.size})</span>
                      </button>
                    )}

                    {/* Delete Locator Button */}
                    <button
                      type="button"
                      onClick={() => promptDeleteLocator(activeLocator.id, activeLocator.code)}
                      className="min-h-[38px] px-3.5 bg-white border border-red-300 text-red-600 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-red-50 transition shadow-xs"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                      <span>Hapus Lokator</span>
                    </button>

                    {/* Close Detail View Button */}
                    <button
                      type="button"
                      onClick={() => handleSelectLocator(null)}
                      aria-label="Tutup panel item"
                      className="w-9 h-9 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 flex items-center justify-center transition"
                    >
                      <span className="material-symbols-outlined text-lg">close</span>
                    </button>
                  </div>
                </div>

                {/* Table Content */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200/80">
                        <th className="py-3 pl-5 pr-2 w-10">
                          <input
                            type="checkbox"
                            checked={
                              filteredActiveItems.length > 0 &&
                              selectedItemIds.size === filteredActiveItems.length
                            }
                            onChange={(e) => handleToggleSelectAll(e.target.checked)}
                            aria-label="Pilih semua item"
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        </th>
                        <th className="py-3 px-3 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Lokator
                        </th>
                        <th className="py-3 px-3 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Nama Item
                        </th>
                        <th className="py-3 px-3 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          ID Unik
                        </th>
                        <th className="py-3 px-3 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">
                          Kuantitas
                        </th>
                        <th className="py-3 px-3 text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Waktu Scan
                        </th>
                        <th className="py-3 pl-3 pr-5 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingItems ? (
                        <tr>
                          <td colSpan={7} className="py-14 text-center">
                            <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-solid border-blue-600 border-r-transparent"></div>
                            <p className="text-xs text-slate-500 mt-2 font-medium">Memuat item...</p>
                          </td>
                        </tr>
                      ) : filteredActiveItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-14 text-center">
                            <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">
                              inventory_2
                            </span>
                            <p className="font-bold text-sm text-slate-900">Tidak ada item ditemukan</p>
                            <p className="text-xs text-slate-500 mt-1">
                              Belum ada item di lokator ini atau tidak ada hasil yang cocok.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        filteredActiveItems.map((item) => {
                          const isExpired = checkIsExpired(item)
                          const isManual = checkIsManual(item)
                          const isChecked = selectedItemIds.has(item.id)

                          return (
                            <tr
                              key={item.id}
                              className={`transition-colors ${isExpired
                                  ? 'bg-amber-50/50 hover:bg-amber-100/60'
                                  : isChecked
                                    ? 'bg-blue-50/40 hover:bg-slate-50'
                                    : 'hover:bg-slate-50/70'
                                }`}
                            >
                              {/* Checkbox */}
                              <td className="py-3.5 pl-5 pr-2">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => handleToggleSelectItem(item.id, e.target.checked)}
                                  aria-label={`Pilih ${item.item_name}`}
                                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                              </td>

                              {/* Lokator Code */}
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-[#1E3A8A]">
                                  {activeLocator.code}
                                </span>
                              </td>

                              {/* Item Name + Badges */}
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-bold text-sm ${isExpired ? 'text-amber-900' : 'text-slate-900'
                                      }`}
                                  >
                                    {item.item_name}
                                  </span>
                                  {isExpired && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300 font-bold text-[10px] tracking-wide">
                                      MD
                                    </span>
                                  )}
                                  {isManual && (
                                    <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold text-[10px]">
                                      Manual
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Unique ID */}
                              <td className="py-3.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {item.unique_id}
                              </td>

                              {/* Qty */}
                              <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full font-mono text-xs font-bold ${isExpired
                                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                      : 'bg-blue-100 text-blue-800'
                                    }`}
                                >
                                  {formatNumber(item.qty)} pcs
                                </span>
                              </td>

                              {/* Time */}
                              <td className="py-3.5 px-3 text-xs text-slate-500 font-mono whitespace-nowrap">
                                {formatTime(item.created_at)}
                              </td>

                              {/* Action: Delete */}
                              <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => promptDeleteItem(item.id, item.item_name)}
                                  className="text-red-600 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                                >
                                  <span className="material-symbols-outlined text-base">delete</span>
                                  <span>Hapus</span>
                                </button>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Table Footer */}
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">
                    Menampilkan {filteredActiveItems.length} item
                  </span>
                  <span className="font-mono font-bold text-[#1E3A8A]">
                    Total:{' '}
                    {formatNumber(
                      filteredActiveItems.reduce((sum, it) => sum + (it.qty || 0), 0)
                    )}{' '}
                    pcs
                  </span>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* INSERT MD MODAL                                             */}
      {/* ─────────────────────────────────────────────────────────── */}
      {isInsertMDModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-xl w-full p-6 shadow-2xl flex flex-col gap-5 animate-slide-up max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl">event_busy</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Insert MD (Material Expired Date)</h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Atur batas tanggal expired material (berlaku ke semua lokator)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsInsertMDModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {/* Input Tanggal MD Sederhana */}
            <form onSubmit={handleSaveMDDate} className="flex flex-col gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Batas Tanggal Expired (MD)
                </label>
                {mdCutoffDate && (
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full font-mono">
                    Aktif: {mdCutoffDate}
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <input
                  type="date"
                  required
                  value={mdFormDate}
                  onChange={(e) => setMdFormDate(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-600 text-white rounded-xl text-xs font-bold hover:bg-amber-700 active:scale-95 transition shadow-xs flex items-center justify-center gap-1.5 shrink-0"
                >
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Simpan Tanggal</span>
                </button>
                {mdCutoffDate && (
                  <button
                    type="button"
                    onClick={handleClearMDDate}
                    className="px-3.5 py-2.5 bg-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-300 transition shrink-0"
                    title="Hapus batasan MD"
                  >
                    Reset
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Item dengan tanggal material ≤ tanggal di atas akan ditandai sebagai <strong>MD (Expired)</strong> di semua lokator. Barcode yang belum memiliki tanggal material dianggap <strong>aman</strong>.
              </p>
            </form>

            {/* Collapsible Daftar Material MD */}
            <div className="flex flex-col border border-slate-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setIsMDListOpen((prev) => !prev)}
                className="p-3.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between gap-2 text-left transition"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Daftar Material MD ({expiredItemsList.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isMDListOpen ? 'Klik untuk menutup' : 'Klik untuk melihat rincian'}
                  </span>
                </div>
                <span className="material-symbols-outlined text-lg text-slate-500 transition-transform">
                  {isMDListOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {isMDListOpen && (
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto bg-white p-1">
                  {expiredItemsList.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-400 font-medium">
                      {mdCutoffDate
                        ? 'Tidak ada material yang melewati tanggal expired.'
                        : 'Belum ada tanggal MD yang diatur.'}
                    </p>
                  ) : (
                    expiredItemsList.map((it) => (
                      <div
                        key={it.id}
                        className="p-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{it.item_name}</p>
                          <span className="text-[11px] text-slate-500 font-mono">
                            Lokator: {it.locatorCode}
                          </span>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px] font-mono shrink-0">
                          {it.itemDate
                            ? `MD: ${String(it.itemDate.getDate()).padStart(2, '0')}/${String(
                                it.itemDate.getMonth() + 1
                              ).padStart(2, '0')}`
                            : 'MD'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsInsertMDModalOpen(false)}
                className="px-5 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200 transition"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* CONFIRMATION MODAL                                          */}
      {/* ─────────────────────────────────────────────────────────── */}
      {pendingConfirm && (
        <div
          id="confirm-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-6 animate-fade-in"
        >
          <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">warning</span>
              </div>
              <div>
                <h3 id="modal-title" className="font-bold text-base text-slate-900">
                  {pendingConfirm.type === 'deleteLocator' && `Hapus Lokator ${pendingConfirm.targetName}?`}
                  {pendingConfirm.type === 'deleteItem' && `Hapus Item ${pendingConfirm.targetName}?`}
                  {pendingConfirm.type === 'bulkDelete' && `Hapus ${pendingConfirm.count} Item Terpilih?`}
                  {pendingConfirm.type === 'logout' && 'Keluar dari Akun?'}
                </h3>
                <p id="modal-message" className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {pendingConfirm.type === 'deleteLocator' &&
                    `Folder lokator ${pendingConfirm.targetName} beserta seluruh item di dalamnya akan dihapus permanen.`}
                  {pendingConfirm.type === 'deleteItem' &&
                    `Item ini akan dihapus dari daftar inventaris lokator.`}
                  {pendingConfirm.type === 'bulkDelete' &&
                    `Semua item yang dicentang (${pendingConfirm.count}) akan dihapus dari daftar lokator.`}
                  {pendingConfirm.type === 'logout' &&
                    `Anda akan mengakhiri sesi Admin (${user?.name || 'Dani'} • ${user?.nik || 'MG057'}).`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[40px] px-5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200 transition"
              >
                Batal
              </button>
              <button
                id="modal-confirm-btn"
                type="button"
                onClick={executePendingAction}
                className="min-h-[40px] px-5 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition shadow-sm"
              >
                {pendingConfirm.type === 'logout' ? 'Ya, Keluar' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
