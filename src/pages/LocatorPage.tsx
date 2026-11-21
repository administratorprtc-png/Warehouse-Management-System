import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import {
  getLocatorById,
  getItemsByLocator,
  createItem,
  createManualItem,
  softDeleteItem,
  restoreItem,
  findItemByUniqueId,
  type Locator,
  type Item,
} from '../lib/api'
import { formatScan, parseScan, type ParsedScan } from '../lib/parser'
import {
  EXPIRED_LABEL,
  formatMdDate,
  getMdDate,
  isExpired,
  isManualItem,
  toIsoDate,
} from '../lib/md'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useToday } from '../hooks/useToday'
import { exportToExcel } from '../lib/exportExcel'
import { LinearBarcode } from '../components/LinearBarcode'
import { AddManualItemModal, type ManualItemInput } from '../components/AddManualItemModal'
import { playSuccessBeep, playDuplicateBuzz, playErrorTone } from '../lib/audio'
import { ProfileButton } from '../components/ProfileDrawer'

type PendingEntry =
  | {
      kind: 'scan'
      tempId: string
      locatorId: string
      scan: ParsedScan
      mdDate: string | null
      timestamp: number
      errorMsg?: string
    }
  | {
      kind: 'manual'
      tempId: string
      locatorId: string
      itemName: string
      qty: number
      mdDate: string
      timestamp: number
      errorMsg?: string
    }

export function LocatorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const today = useToday()

  const [locator, setLocator] = useState<Locator | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Scanner state
  const [scanError, setScanError] = useState<{ raw: string; message: string } | null>(null)
  const [scanToast, setScanToast] = useState<{
    kind: 'success' | 'duplicate'
    text: string
  } | null>(null)
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null)
  const [duplicateBanner, setDuplicateBanner] = useState<{
    uniqueId: string
    existingLocatorCode: string | null
    itemName: string
  } | null>(null)
  const [justAddedId, setJustAddedId] = useState<string | null>(null)
  const [isManualModalOpen, setIsManualModalOpen] = useState(false)

  // Hardware wedge scanner refs
  const scanInputRef = useRef<HTMLInputElement>(null)
  const lastScanTimeRef = useRef<number>(0)
  const lastScanCodeRef = useRef<string>('')

  // Camera scanner
  const [isCameraActive, setIsCameraActive] = useState(false)
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

  // Pending queue for offline / network failure scans and manual items
  const storageKey = useMemo(() => `locator_pending_v2_${id}`, [id])
  const [pendingQueue, setPendingQueue] = useState<PendingEntry[]>(() => {
    try {
      const saved =
        localStorage.getItem(`locator_pending_v2_${id}`) ??
        localStorage.getItem(`locator_pending_${id}`)
      if (!saved) return []
      const parsed = JSON.parse(saved) as Array<Partial<PendingEntry> & { scan?: ParsedScan }>
      return parsed.map((entry) => {
        if (entry.kind === 'manual') return entry as Extract<PendingEntry, { kind: 'manual' }>
        return {
          kind: 'scan' as const,
          tempId: entry.tempId ?? `legacy_${Date.now()}_${Math.random()}`,
          locatorId: entry.locatorId ?? id ?? '',
          scan: entry.scan as ParsedScan,
          mdDate: entry.mdDate ?? null,
          timestamp: entry.timestamp ?? Date.now(),
          errorMsg: entry.errorMsg,
        }
      })
    } catch {
      return []
    }
  })

  // Undo soft delete state
  const [deletedUndoItem, setDeletedUndoItem] = useState<Item | null>(null)
  const undoTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Sync pendingQueue to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(pendingQueue))
    } catch (err) {
      console.error('Failed to sync pending queue:', err)
    }
  }, [pendingQueue, storageKey])

  // Load locator details & items
  const loadData = useCallback(async () => {
    if (!id) return
    try {
      setError(null)
      const [locData, itemsData] = await Promise.all([
        getLocatorById(id),
        getItemsByLocator(id),
      ])
      if (!locData) {
        setError('Lokator tidak ditemukan')
        return
      }
      setLocator(locData)
      setItems(itemsData)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal memuat data')
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Auto-retry pending scans when returning online
  useEffect(() => {
    if (isOnline && pendingQueue.length > 0) {
      retryPendingScans()
    }
  }, [isOnline]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep input focused for continuous hardware scanning
  useEffect(() => {
    if (!isCameraActive) {
      scanInputRef.current?.focus()
    }
  }, [isCameraActive, items])

  const showScanToast = (kind: 'success' | 'duplicate', text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setScanToast({ kind, text })
    toastTimerRef.current = setTimeout(() => setScanToast(null), 3500)
  }

  // Handle item scan execution
  const processScan = async (rawInput: string) => {
    if (!id) return
    const now = Date.now()
    const trimmed = rawInput.trim()

    // 1 second debounce against double-submit
    if (
      trimmed === lastScanCodeRef.current &&
      now - lastScanTimeRef.current < 1000
    ) {
      return
    }
    lastScanTimeRef.current = now
    lastScanCodeRef.current = trimmed

    setScanError(null)
    setDuplicateBanner(null)

    // Parse scan string
    const result = parseScan(trimmed)
    if (!result.ok) {
      playErrorTone()
      setScanError({
        raw: trimmed,
        message: result.error.message,
      })
      return
    }

    const { item_name, qty, unique_id } = result.value
    const mdDateValue = getMdDate(
      { item_name, unique_id, is_manual: false, md_date: null },
      new Date()
    )
    const mdDate = mdDateValue ? toIsoDate(mdDateValue) : null

    try {
      const newItem = await createItem(id, item_name, qty, unique_id, mdDate)
      playSuccessBeep()
      // Add row at top
      setItems((prev) => [newItem, ...prev])
      setJustAddedId(newItem.id)
      setTimeout(() => setJustAddedId(null), 1200)

      showScanToast('success', `Item ${formatScan(result.value)} Masuk`)
      scanInputRef.current?.focus()
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (err?.code === '23505') {
        playDuplicateBuzz()
        showScanToast('duplicate', `Item ${formatScan(result.value)} gagal, sudah di scan`)
        // Duplicate unique_id violation
        const existing = await findItemByUniqueId(unique_id)
        setDuplicateBanner({
          uniqueId: unique_id,
          itemName: item_name,
          existingLocatorCode: existing?.locators?.code ?? 'lain',
        })
      } else {
        playErrorTone()
        // Network or server error: do not lose scan! Put in pending queue
        const pendingItem: Extract<PendingEntry, { kind: 'scan' }> = {
          kind: 'scan',
          tempId: `pending_${Date.now()}_${Math.random()}`,
          locatorId: id,
          scan: result.value,
          mdDate,
          timestamp: Date.now(),
          errorMsg: err?.message || 'Gagal terhubung ke server',
        }
        setPendingQueue((prev) => [pendingItem, ...prev])
      }
    }
  }

  const handleAddManualItem = async (input: ManualItemInput) => {
    if (!id) return

    try {
      const newItem = await createManualItem(
        id,
        input.itemName,
        input.qty,
        input.mdDate
      )
      playSuccessBeep()
      setItems((prev) => [newItem, ...prev])
      setJustAddedId(newItem.id)
      setTimeout(() => setJustAddedId(null), 1200)
      showScanToast('success', `Item manual ${input.itemName} masuk`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (err?.code === '23505') return
      playErrorTone()
      const pendingItem: Extract<PendingEntry, { kind: 'manual' }> = {
        kind: 'manual',
        tempId: `manual_${Date.now()}_${Math.random()}`,
        locatorId: id,
        itemName: input.itemName,
        qty: input.qty,
        mdDate: input.mdDate,
        timestamp: Date.now(),
        errorMsg: err?.message || 'Gagal terhubung ke server',
      }
      setPendingQueue((prev) => [pendingItem, ...prev])
      showScanToast('duplicate', 'Item manual disimpan di antrean, menunggu kirim')
    }
  }

  // Retry sending all pending scans and manual items
  const retryPendingScans = async () => {
    if (pendingQueue.length === 0) return
    const queueToProcess = [...pendingQueue]
    const remainingQueue: PendingEntry[] = []

    for (const entry of queueToProcess) {
      try {
        const created =
          entry.kind === 'scan'
            ? await createItem(
                entry.locatorId,
                entry.scan.item_name,
                entry.scan.qty,
                entry.scan.unique_id,
                entry.mdDate
              )
            : await createManualItem(
                entry.locatorId,
                entry.itemName,
                entry.qty,
                entry.mdDate
              )
        if (created.locator_id === id) {
          setItems((prev) => [created, ...prev])
        }
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (err?.code === '23505') {
          // It was already saved or is duplicate
          continue
        } else {
          remainingQueue.push({
            ...entry,
            errorMsg: err?.message || 'Gagal mengirim ulang',
          })
        }
      }
    }
    setPendingQueue(remainingQueue)
  }

  // Camera controls
  const startCamera = async () => {
    setIsCameraActive(true)
    setScanError(null)

    setTimeout(async () => {
      try {
        // If an instance was previously initialized, make sure it's cleared
        if (html5QrCodeRef.current) {
          try {
            if (html5QrCodeRef.current.isScanning) {
              await html5QrCodeRef.current.stop()
            }
            html5QrCodeRef.current.clear()
          } catch {}
          html5QrCodeRef.current = null
        }

        const scanner = new Html5Qrcode('locator-folder-camera')
        html5QrCodeRef.current = scanner
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            processScan(decodedText)
            stopCamera()
          },
          () => {}
        )
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        console.error('Camera start error:', err)
        setIsCameraActive(false)
        setScanError({
          raw: '',
          message: 'Kamera tidak dapat diakses. Pastikan izin kamera aktif.',
        })
      }
    }, 50)
  }

  const stopCamera = async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop()
        }
        html5QrCodeRef.current.clear()
      } catch (err) {
        console.error(err)
      } finally {
        html5QrCodeRef.current = null
        setIsCameraActive(false)
        scanInputRef.current?.focus()
      }
    } else {
      setIsCameraActive(false)
    }
  }

  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current?.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {})
      }
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Soft delete item with 5-second undo toast
  const handleDeleteItem = async (item: Item) => {
    // Remove from UI immediately
    setItems((prev) => prev.filter((i) => i.id !== item.id))
    setDeletedUndoItem(item)

    // Clear previous timer
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)

    // Perform DB soft delete
    try {
      await softDeleteItem(item.id)
    } catch (err) {
      console.error('Error soft deleting:', err)
    }

    // Set 5-second dismiss timer
    undoTimerRef.current = setTimeout(() => {
      setDeletedUndoItem(null)
    }, 5000)
  }

  // Restore undo item
  const handleUndoDelete = async () => {
    if (!deletedUndoItem) return
    const itemToRestore = deletedUndoItem
    setDeletedUndoItem(null)
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)

    try {
      await restoreItem(itemToRestore.id)
      setItems((prev) => [itemToRestore, ...prev])
    } catch (err) {
      console.error('Error restoring item:', err)
    }
  }

  // Excel Export for this folder
  const handleExportFolder = async () => {
    if (!id || !locator) return
    try {
      await exportToExcel(id, locator.code)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      alert(err?.message || 'Gagal mengekspor data lokator ini.')
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-subtle">
        <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
          progress_activity
        </span>
      </div>
    )
  }

  if (error || !locator) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-surface-subtle p-6 text-center">
        <span className="material-symbols-rounded text-4xl text-danger">error</span>
        <h2 className="mt-2 text-base font-bold text-ink">Terjadi Masalah</h2>
        <p className="mt-1 text-xs text-ink-secondary">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="btn-primary mt-4"
        >
          Kembali ke Beranda
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-subtle pb-32">
      {/* Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-white/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink hover:bg-surface-muted active:scale-95"
            title="Kembali ke Beranda"
          >
            <span className="material-symbols-rounded text-xl">arrow_back</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-base font-bold text-ink">
                {locator.code}
              </h1>
              {/* Online Dot */}
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline ? 'bg-success' : 'bg-danger animate-pulse'
                }`}
                title={isOnline ? 'Online' : 'Offline'}
              />
            </div>
            {locator.description && (
              <p className="text-[11px] text-ink-secondary line-clamp-1">
                {locator.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Export this folder */}
          <button
            type="button"
            onClick={handleExportFolder}
            title="Ekspor Excel Lokator ini"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink hover:bg-surface-muted active:scale-95"
          >
            <span className="material-symbols-rounded text-lg text-success">
              table_view
            </span>
          </button>
          <ProfileButton />
        </div>
      </header>

      {/* Duplicate Unique ID Banner */}
      {duplicateBanner && (
        <div className="mx-4 mt-3 rounded-2xl bg-danger-light p-4 border border-danger/30 animate-fade-in">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2 text-danger font-bold text-sm">
              <span className="material-symbols-rounded text-xl">warning</span>
              <span>Sudah di-scan!</span>
            </div>
            <button
              type="button"
              onClick={() => setDuplicateBanner(null)}
              className="text-danger/70 hover:text-danger"
            >
              <span className="material-symbols-rounded text-base">close</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-ink">
            Item <strong>{duplicateBanner.itemName}</strong> (
            <span className="font-mono text-[11px] font-semibold">{duplicateBanner.uniqueId}</span>
            ) sudah terdaftar di lokator{' '}
            <strong className="font-mono uppercase text-danger">
              {duplicateBanner.existingLocatorCode}
            </strong>
            .
          </p>
        </div>
      )}

      {/* Parse Error Banner */}
      {scanError && (
        <div className="mx-4 mt-3 rounded-2xl bg-danger-light p-4 border border-danger/30 animate-fade-in">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2 text-danger font-bold text-sm">
              <span className="material-symbols-rounded text-xl">error</span>
              <span>Format Scan Tidak Dikenali</span>
            </div>
            <button
              type="button"
              onClick={() => setScanError(null)}
              className="text-danger/70 hover:text-danger"
            >
              <span className="material-symbols-rounded text-base">close</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-ink">{scanError.message}</p>
          {scanError.raw && (
            <div className="mt-2 rounded-xl bg-white/70 p-2 font-mono text-[11px] text-ink break-all border border-danger/20">
              Raw: {scanError.raw}
            </div>
          )}
          <p className="mt-1 text-[11px] text-ink-muted">
            Format yang diharapkan: {'{nama_item}.{qty}.{unique_id}'}
          </p>
        </div>
      )}

      {/* Hidden input keeps the hardware wedge scanner connected */}
      <input
        ref={scanInputRef}
        type="text"
        inputMode="none"
        autoComplete="off"
        className="fixed -top-96 left-0 opacity-0 pointer-events-none"
        aria-hidden="true"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const value = e.currentTarget.value
            e.currentTarget.value = ''
            if (value.trim()) processScan(value)
          }
        }}
      />

      {/* Scan result popup */}
      {scanToast && (
        <div
          role="status"
          className={`fixed inset-x-4 top-[70px] z-50 mx-auto max-w-sm animate-fade-in rounded-2xl border p-3.5 text-xs font-semibold shadow-lg ${
            scanToast.kind === 'success'
              ? 'border-success/30 bg-success-light text-success'
              : 'border-danger/30 bg-danger-light text-danger'
          }`}
        >
          <div className="flex items-start gap-2">
            <span className="material-symbols-rounded text-lg">
              {scanToast.kind === 'success' ? 'check_circle' : 'error'}
            </span>
            <span className="font-mono break-all">{scanToast.text}</span>
          </div>
        </div>
      )}

      {/* Camera viewfinder */}
      <section
        className={`fixed inset-x-0 bottom-[132px] z-40 px-4 ${
          isCameraActive ? 'block' : 'hidden'
        }`}
      >
        <div className="relative overflow-hidden rounded-2xl bg-black p-2 shadow-lg">
          <div id="locator-folder-camera" className="w-full min-h-[220px]" />
          <button
            type="button"
            onClick={stopCamera}
            className="absolute top-3 right-3 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-sm z-10"
          >
            <span className="material-symbols-rounded text-lg">close</span>
          </button>
        </div>
      </section>

      {/* Pending Offline Queue Banner */}
      {pendingQueue.length > 0 && (
        <section className="mx-4 mt-2">
          <div className="rounded-2xl bg-warning-light p-3 border border-warning/30 flex items-center justify-between">
            <div className="flex items-center gap-2 text-warning">
              <span className="material-symbols-rounded text-xl animate-pulse">
                cloud_off
              </span>
              <span className="text-xs font-bold text-ink">
                {pendingQueue.length} item menunggu kirim
              </span>
            </div>
            <button
              type="button"
              onClick={retryPendingScans}
              className="flex items-center gap-1 rounded-xl bg-warning px-3 py-1.5 text-xs font-semibold text-white active:scale-95 shadow-xs"
            >
              <span className="material-symbols-rounded text-sm">sync</span>
              Kirim Sekarang
            </button>
          </div>
        </section>
      )}

      {/* Soft Delete Undo Toast */}
      {deletedUndoItem && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-24 inset-x-4 z-40 mx-auto max-w-sm rounded-2xl bg-ink p-3.5 text-white shadow-xl flex items-center justify-between animate-fade-in"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-rounded text-danger text-xl">
              delete
            </span>
            <span className="text-xs font-medium">
              Item <strong>{deletedUndoItem.item_name}</strong> dihapus
            </span>
          </div>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="rounded-xl bg-primary-600 px-3 py-1.5 text-xs font-bold text-white active:scale-95"
          >
            Batal (Undo)
          </button>
        </aside>
      )}

      {/* Items List */}
      <main className="px-4 pt-2 flex-1">
        <div className="card mb-4 border border-border p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Barcode Lokator
              </span>
              <span className="font-mono text-sm font-bold text-ink">
                {locator.code}
              </span>
            </div>
            <span className="material-symbols-rounded text-lg text-primary-600">
              barcode
            </span>
          </div>

          <div className="flex justify-center overflow-hidden rounded-xl bg-white p-2">
            <LinearBarcode value={locator.code} />
          </div>

          <p className="mt-2 text-center text-[11px] text-ink-secondary">
            Pindai barcode ini untuk membuka lokator
          </p>
        </div>

        <div className="flex items-center justify-between pb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Daftar Item ({items.length})
          </h2>
        </div>

        {items.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center text-center p-6 rounded-3xl border border-dashed border-border bg-white">
            <span className="material-symbols-rounded text-4xl text-ink-muted">
              qr_code_scanner
            </span>
            <h3 className="mt-2 text-sm font-bold text-ink">Belum Ada Item</h3>
            <p className="mt-1 text-xs text-ink-secondary max-w-xs">
              Arahkan barcode scanner untuk memindai item dan menambahkannya ke lokator ini.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const isJustAdded = item.id === justAddedId
              const expired = isExpired(item, today)
              const manual = isManualItem(item)
              const mdDateValue = getMdDate(item, today)

              return (
                <div
                  key={item.id}
                  className={`card p-3.5 border transition-all flex items-center justify-between gap-3 ${
                    expired
                      ? '!bg-red-50 !border-red-300 shadow-none'
                      : 'border-border'
                  } ${isJustAdded ? 'animate-flash-green' : ''}`}
                >
                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3
                        className={`font-semibold text-sm truncate ${
                          expired ? 'text-red-800' : 'text-ink'
                        }`}
                      >
                        {item.item_name}
                      </h3>
                      {manual && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          Manual
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-ink-secondary truncate">
                      {item.unique_id ?? 'Tanpa ID unik'}
                    </p>
                    {mdDateValue && (
                      <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
                        MD: {formatMdDate(mdDateValue, false)}
                      </p>
                    )}
                    {expired && (
                      <p className="mt-1 flex items-center gap-1 rounded-lg bg-red-100 px-2 py-1 text-[11px] font-bold text-red-700 border border-red-200">
                        <span className="material-symbols-rounded text-sm">
                          event_busy
                        </span>
                        {EXPIRED_LABEL}
                      </p>
                    )}
                    {item.user_name && (
                      <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                        Oleh: {item.user_name}
                        {item.user_nik ? ` · ${item.user_nik}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Right: Qty + Delete button */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                        expired
                          ? 'bg-red-100 text-red-800 border-red-300'
                          : 'bg-primary-50 text-primary-700 border-primary-200'
                      }`}
                    >
                      <span className="text-[10px] uppercase font-normal opacity-70">
                        Qty:
                      </span>
                      <span>{item.qty}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      title="Hapus item"
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:bg-danger-light hover:text-danger active:scale-90"
                    >
                      <span className="material-symbols-rounded text-lg">
                        delete
                      </span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* Fixed Bottom Label QR Button */}
      <footer className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-white px-4 py-3 shadow-lg">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={isCameraActive ? stopCamera : startCamera}
            className="btn-secondary w-full"
          >
            <span className="material-symbols-rounded text-lg">photo_camera</span>
            Scan QR Code
          </button>

          <button
            type="button"
            onClick={() => setIsManualModalOpen(true)}
            className="btn-secondary w-full"
          >
            <span className="material-symbols-rounded text-lg">edit_note</span>
            Tambah Item Manual
          </button>

          <button
            type="button"
            disabled={items.length === 0}
            onClick={() =>
              navigate(`/lokator/${locator.id}/qr`, {
                state: { items, locatorCode: locator.code },
              })
            }
            className="btn-primary w-full"
          >
            <span className="material-symbols-rounded text-lg">qr_code_2</span>
            Label QR
          </button>
        </div>
      </footer>

      <AddManualItemModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        onSubmit={handleAddManualItem}
      />
    </div>
  )
}
