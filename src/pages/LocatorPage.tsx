import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import {
  getLocatorById,
  getItemsByLocator,
  createItem,
  updateItemQty,
  softDeleteItem,
  restoreItem,
  findItemByUniqueId,
  type Locator,
  type Item,
} from '../lib/api'
import { parseScan, type ParsedScan } from '../lib/parser'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { exportToExcel } from '../lib/exportExcel'
import { EditQtyModal } from '../components/EditQtyModal'
import { playSuccessBeep, playDuplicateBuzz, playErrorTone } from '../lib/audio'

interface PendingScan {
  tempId: string
  locatorId: string
  scan: ParsedScan
  timestamp: number
  errorMsg?: string
}

export function LocatorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()

  const [locator, setLocator] = useState<Locator | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Scanner state
  const [scanText, setScanText] = useState('')
  const [scanError, setScanError] = useState<{ raw: string; message: string } | null>(null)
  const [duplicateBanner, setDuplicateBanner] = useState<{
    uniqueId: string
    existingLocatorCode: string | null
    itemName: string
  } | null>(null)
  const [justAddedId, setJustAddedId] = useState<string | null>(null)

  // Hardware wedge scanner refs
  const scanInputRef = useRef<HTMLInputElement>(null)
  const lastScanTimeRef = useRef<number>(0)
  const lastScanCodeRef = useRef<string>('')

  // Camera scanner
  const [isCameraActive, setIsCameraActive] = useState(false)
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

  // Pending queue for offline / network failure scans
  const storageKey = useMemo(() => `locator_pending_${id}`, [id])
  const [pendingQueue, setPendingQueue] = useState<PendingScan[]>(() => {
    try {
      const saved = localStorage.getItem(`locator_pending_${id}`)
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  // Edit Qty Modal
  const [editingItem, setEditingItem] = useState<Item | null>(null)

  // Undo soft delete state
  const [deletedUndoItem, setDeletedUndoItem] = useState<Item | null>(null)
  const undoTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Static checkbox states (UI only, per spec)
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({})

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
    if (!isCameraActive && !editingItem) {
      scanInputRef.current?.focus()
    }
  }, [isCameraActive, editingItem, items])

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

    try {
      const newItem = await createItem(id, item_name, qty, unique_id)
      playSuccessBeep()
      // Add row at top
      setItems((prev) => [newItem, ...prev])
      setJustAddedId(newItem.id)
      setTimeout(() => setJustAddedId(null), 1200)

      setScanText('')
      scanInputRef.current?.focus()
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (err?.code === '23505') {
        playDuplicateBuzz()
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
        const pendingItem: PendingScan = {
          tempId: `pending_${Date.now()}_${Math.random()}`,
          locatorId: id,
          scan: result.value,
          timestamp: Date.now(),
          errorMsg: err?.message || 'Gagal terhubung ke server',
        }
        setPendingQueue((prev) => [pendingItem, ...prev])
        setScanText('')
      }
    }
  }

  // Retry sending all pending scans
  const retryPendingScans = async () => {
    if (!id || pendingQueue.length === 0) return
    const queueToProcess = [...pendingQueue]
    const remainingQueue: PendingScan[] = []

    for (const item of queueToProcess) {
      try {
        const created = await createItem(
          id,
          item.scan.item_name,
          item.scan.qty,
          item.scan.unique_id
        )
        setItems((prev) => [created, ...prev])
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (err?.code === '23505') {
          // It was already saved or is duplicate
          continue
        } else {
          remainingQueue.push({
            ...item,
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

  // Save updated Qty
  const handleSaveQty = async (item: Item, newQty: number) => {
    const updated = await updateItemQty(item.id, newQty)
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)))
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

  // Compute summary totals from real data
  const totalItemCount = items.length
  const totalQtySum = useMemo(() => {
    return items.reduce((sum, item) => sum + (item.qty || 0), 0)
  }, [items])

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

          {/* QR Generator Link */}
          <button
            type="button"
            onClick={() => navigate(`/lokator/${locator.id}/qr`)}
            title="Cetak / Buat Label QR"
            className="flex h-10 items-center gap-1.5 rounded-xl bg-primary-50 px-3 text-xs font-bold text-primary-700 active:scale-95 border border-primary-200"
          >
            <span className="material-symbols-rounded text-lg">qr_code_2</span>
            <span>Label QR</span>
          </button>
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

      {/* Sticky Hardware & Camera Scan Bar */}
      <section className="sticky top-[61px] z-20 bg-surface-subtle px-4 pt-3 pb-2">
        <div className="rounded-2xl bg-white p-2 shadow-card border border-border">
          <div className="relative flex items-center">
            <span className="material-symbols-rounded absolute left-3 text-xl text-primary-600 pointer-events-none">
              barcode_scanner
            </span>
            <input
              ref={scanInputRef}
              type="text"
              value={scanText}
              onChange={(e) => setScanText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (scanText.trim()) {
                    processScan(scanText)
                  }
                }
              }}
              placeholder="Scan barcode item (Enter)..."
              className="input-field pl-10 pr-12 font-mono text-xs font-semibold !h-11 !min-h-[44px]"
            />
            <button
              type="button"
              onClick={isCameraActive ? stopCamera : startCamera}
              title="Buka kamera scan"
              className="absolute right-2 rounded-lg p-2 text-ink-secondary hover:text-primary-600 active:scale-95"
            >
              <span className="material-symbols-rounded text-2xl">
                photo_camera
              </span>
            </button>
          </div>

          {/* Camera Viewfinder */}
          <div
            className={`mt-3 overflow-hidden rounded-2xl bg-black relative ${
              isCameraActive ? 'block' : 'hidden'
            }`}
          >
            <div id="locator-folder-camera" className="w-full min-h-[220px]" />
            <button
              type="button"
              onClick={stopCamera}
              className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-sm z-10"
            >
              <span className="material-symbols-rounded text-lg">close</span>
            </button>
          </div>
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
                {pendingQueue.length} scan menunggu kirim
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
        <div className="flex items-center justify-between pb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Daftar Item ({items.length})
          </h2>
          <span className="text-xs text-ink-muted">
            Tap qty untuk mengubah
          </span>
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
              const isChecked = !!checkedIds[item.id]

              return (
                <div
                  key={item.id}
                  className={`card p-3.5 border border-border transition-all flex items-center justify-between gap-3 ${
                    isJustAdded ? 'animate-flash-green' : ''
                  }`}
                >
                  {/* Left: Static circle checkbox (UI visual only, per spec) */}
                  <button
                    type="button"
                    onClick={() =>
                      setCheckedIds((prev) => ({
                        ...prev,
                        [item.id]: !prev[item.id],
                      }))
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-border text-primary-600 hover:border-primary-500 active:scale-90"
                    title="Tandai item"
                  >
                    {isChecked ? (
                      <span className="material-symbols-rounded text-2xl text-primary-600">
                        check_circle
                      </span>
                    ) : (
                      <span className="material-symbols-rounded text-xl text-ink-muted">
                        radio_button_unchecked
                      </span>
                    )}
                  </button>

                  {/* Middle: Details */}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm text-ink truncate">
                      {item.item_name}
                    </h3>
                    <p className="font-mono text-[11px] text-ink-secondary truncate">
                      {item.unique_id}
                    </p>
                  </div>

                  {/* Right: Qty pill (tap to edit) + Delete button */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingItem(item)}
                      title="Klik untuk mengubah jumlah (Qty)"
                      className="flex items-center gap-1 rounded-xl bg-primary-50 px-2.5 py-1.5 text-xs font-bold text-primary-700 border border-primary-200 active:scale-95"
                    >
                      <span className="text-[10px] uppercase font-normal text-primary-500">
                        Qty:
                      </span>
                      <span>{item.qty}</span>
                    </button>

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

      {/* Fixed Sticky Footer Summary & Done Button */}
      <footer className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-white px-4 py-3 shadow-lg flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted block">
              Total Item
            </span>
            <span className="font-mono text-base font-bold text-ink">
              {totalItemCount}
            </span>
          </div>

          <div className="h-7 w-px bg-border" />

          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted block">
              Total Qty
            </span>
            <span className="font-mono text-base font-bold text-primary-700">
              {totalQtySum}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Selesai Button: per spec, just navigates back to Home */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="btn-primary !py-2.5 !px-5 !min-h-[44px] text-xs"
          >
            <span className="material-symbols-rounded text-base">check</span>
            Selesai
          </button>
        </div>
      </footer>

      {/* Edit Qty Modal */}
      <EditQtyModal
        item={editingItem}
        isOpen={!!editingItem}
        onClose={() => setEditingItem(null)}
        onSave={handleSaveQty}
      />
    </div>
  )
}
