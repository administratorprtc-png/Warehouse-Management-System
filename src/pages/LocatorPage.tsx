import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import {
  getLocatorById,
  getLocatorSummaries,
  getItemsByLocator,
  getPartsMaster,
  createItem,
  createManualItem,
  relocateItem,
  type Locator,
  type LocatorSummary,
  type Item,
} from '../lib/api'
import {
  formatScan,
  parseDirective,
  parseScan,
  type ParsedScan,
} from '../lib/parser'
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
import { AddManualItemModal, type ManualItemInput } from '../components/AddManualItemModal'
import { playSuccessBeep, playErrorTone } from '../lib/audio'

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
      mdDate: string | null
      timestamp: number
      errorMsg?: string
    }

export function LocatorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mode = searchParams.get('mode') === 'move' ? 'move' : 'in'
  const modeLabel = mode.toUpperCase()
  const isOnline = useOnlineStatus()
  const today = useToday()

  const [locator, setLocator] = useState<Locator | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [locatorSummaries, setLocatorSummaries] = useState<LocatorSummary[]>([])
  const [knownParts, setKnownParts] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Scanner state
  const [scanError, setScanError] = useState<{ raw: string; message: string } | null>(null)
  const [scanToast, setScanToast] = useState<{
    kind: 'success' | 'duplicate' | 'info'
    text: string
  } | null>(null)
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null)
  const [justAddedId, setJustAddedId] = useState<string | null>(null)
  const [isManualModalOpen, setIsManualModalOpen] = useState(false)
  const [moveState, setMoveState] = useState<{
    item: Item
    toLocatorId: string
    qty: string
    note: string
    error: string | null
    busy: boolean
  } | null>(null)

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
      const [locData, itemsData, summariesData] = await Promise.all([
        getLocatorById(id),
        getItemsByLocator(id),
        getLocatorSummaries().catch(() => [] as LocatorSummary[]),
      ])
      if (!locData) {
        setError('Locator not found')
        return
      }
      setLocator(locData)
      setItems(itemsData)
      setLocatorSummaries(summariesData)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Failed to load data')
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    let isCurrent = true
    getPartsMaster()
      .then((parts) => {
        if (isCurrent) setKnownParts(parts.map((part) => part.part))
      })
      .catch(() => {})
    return () => {
      isCurrent = false
    }
  }, [])

  const usedCapacity = useMemo(
    () => items.reduce((sum, it) => sum + (it.qty || 0), 0),
    [items]
  )
  const maxCapacity = locator?.max_capacity ?? 10000
  const availableCapacity = maxCapacity - usedCapacity
  const isLocatorFull = availableCapacity <= 0

  const destinationLocators = useMemo(
    () => locatorSummaries.filter((loc) => loc.id !== id),
    [locatorSummaries, id]
  )

  const openMoveModal = useCallback(
    (item: Item, initialQty?: number) => {
      const defaultDest = destinationLocators[0]?.id ?? ''
      const clampedQty = Math.max(1, Math.min(initialQty ?? item.qty, item.qty))
      setMoveState({
        item,
        toLocatorId: defaultDest,
        qty: String(clampedQty),
        note: '',
        error: null,
        busy: false,
      })
    },
    [destinationLocators]
  )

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

  const showScanToast = (kind: 'success' | 'duplicate' | 'info', text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setScanToast({ kind, text })
    toastTimerRef.current = setTimeout(() => setScanToast(null), 3500)
  }

  const isNetworkFailure = (err: unknown): boolean => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return true
    const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? '')
    return /failed to fetch|networkerror|network request failed|load failed|timeout/i.test(msg)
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

    const directive = parseDirective(trimmed, knownParts)
    if (directive.kind === 'locator') {
      showScanToast('info', `Locator ${directive.locator} recognized (${modeLabel} mode)`)
      scanInputRef.current?.focus()
      return
    }

    const result = directive.item
      ? ({ ok: true as const, value: directive.item } as const)
      : parseScan(trimmed, knownParts)
    if (!result.ok) {
      playErrorTone()
      setScanError({
        raw: trimmed,
        message: result.error.message,
      })
      return
    }

    const { item_name, qty, unique_id } = result.value

    if (mode === 'move') {
      const matchingItem = items.find(
        (it) => it.item_name.toUpperCase() === item_name.toUpperCase()
      )
      if (!matchingItem) {
        playErrorTone()
        setScanError({
          raw: trimmed,
          message: `Part "${item_name}" is not in stock in locator ${locator?.code ?? ''}`,
        })
        return
      }
      playSuccessBeep()
      openMoveModal(matchingItem, qty)
      return
    }

    if (usedCapacity + qty > maxCapacity) {
      playErrorTone()
      setScanError({
        raw: trimmed,
        message: 'Target locator is at full capacity',
      })
      return
    }

    const mdDateValue = getMdDate(
      { item_name, unique_id: unique_id ?? null, is_manual: false, md_date: null },
      new Date()
    )
    const mdDate = mdDateValue ? toIsoDate(mdDateValue) : null

    try {
      const newItem = await createItem(id, item_name, qty, mdDate)
      playSuccessBeep()
      // Add row at top (or replace if aggregated into existing row)
      setItems((prev) => [newItem, ...prev.filter((it) => it.id !== newItem.id)])
      setJustAddedId(newItem.id)
      setTimeout(() => setJustAddedId(null), 1200)

      const toastText = newItem.keterangan
        ? `${formatScan(result.value)} (${newItem.keterangan})`
        : `Item ${formatScan(result.value)} Added`
      showScanToast('success', `${toastText} [${modeLabel}]`)
      scanInputRef.current?.focus()
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      playErrorTone()
      if (!isNetworkFailure(err)) {
        setScanError({
          raw: trimmed,
          message: err?.message || 'Failed to save scanned item',
        })
        return
      }
      // Network error: keep scan in offline pending queue
      const pendingItem: Extract<PendingEntry, { kind: 'scan' }> = {
        kind: 'scan',
        tempId: `pending_${Date.now()}_${Math.random()}`,
        locatorId: id,
        scan: result.value,
        mdDate,
        timestamp: Date.now(),
        errorMsg: err?.message || 'Failed to connect to server',
      }
      setPendingQueue((prev) => [pendingItem, ...prev])
    }
  }

  const handleAddManualItem = async (input: ManualItemInput) => {
    if (!id) return

    if (usedCapacity + input.qty > maxCapacity) {
      playErrorTone()
      throw new Error('Target locator is at full capacity')
    }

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
      showScanToast('success', `Manual item ${input.itemName} added`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      playErrorTone()
      if (!isNetworkFailure(err)) {
        throw new Error(err?.message || 'Failed to save manual item')
      }
      const pendingItem: Extract<PendingEntry, { kind: 'manual' }> = {
        kind: 'manual',
        tempId: `manual_${Date.now()}_${Math.random()}`,
        locatorId: id,
        itemName: input.itemName,
        qty: input.qty,
        mdDate: input.mdDate,
        timestamp: Date.now(),
        errorMsg: err?.message || 'Failed to connect to server',
      }
      setPendingQueue((prev) => [pendingItem, ...prev])
      showScanToast('duplicate', 'Manual item saved to queue, pending sync')
    }
  }

  const handleConfirmMove = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!moveState || moveState.busy) return

    const qtyNum = Number(moveState.qty)
    if (!moveState.toLocatorId) {
      setMoveState((prev) => (prev ? { ...prev, error: 'Select a destination locator' } : prev))
      return
    }
    if (!Number.isInteger(qtyNum) || qtyNum <= 0 || qtyNum > moveState.item.qty) {
      setMoveState((prev) =>
        prev
          ? { ...prev, error: `Quantity must be between 1 and ${moveState.item.qty}` }
          : prev
      )
      return
    }

    const dest = destinationLocators.find((loc) => loc.id === moveState.toLocatorId)
    if (dest && dest.used_capacity + qtyNum > dest.max_capacity) {
      playErrorTone()
      setMoveState((prev) =>
        prev ? { ...prev, error: 'Target locator is at full capacity' } : prev
      )
      return
    }

    setMoveState((prev) => (prev ? { ...prev, busy: true, error: null } : prev))
    try {
      await relocateItem({
        itemId: moveState.item.id,
        toLocatorId: moveState.toLocatorId,
        qty: qtyNum,
        note: moveState.note.trim() || undefined,
      })
      playSuccessBeep()
      const destCode = dest?.code ?? 'destination'
      const movedName = moveState.item.item_name
      setMoveState(null)
      await loadData()
      showScanToast('success', `Moved ${qtyNum} pcs of ${movedName} to ${destCode}`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      playErrorTone()
      setMoveState((prev) =>
        prev
          ? { ...prev, busy: false, error: err?.message || 'Failed to move item' }
          : prev
      )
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
                entry.mdDate
              )
            : await createManualItem(
                entry.locatorId,
                entry.itemName,
                entry.qty,
                entry.mdDate
              )
        if (created.locator_id === id) {
          setItems((prev) => [created, ...prev.filter((it) => it.id !== created.id)])
        }
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        remainingQueue.push({
          ...entry,
          errorMsg: err?.message || 'Failed to resend',
        })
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
          message: 'Camera could not be accessed. Ensure camera permission is granted.',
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
        <h2 className="mt-2 text-base font-bold text-ink">An Issue Occurred</h2>
        <p className="mt-1 text-xs text-ink-secondary">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="btn-primary mt-4"
        >
          Back to Home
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
            title="Back to Home"
          >
            <span className="material-symbols-rounded text-xl">arrow_back</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-base font-bold text-ink">
                {locator.code}
              </h1>
              <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-bold uppercase text-primary-700">
                {modeLabel}
              </span>
              {/* Online Dot */}
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline ? 'bg-success' : 'bg-danger animate-pulse'
                }`}
                title={isOnline ? 'Online' : 'Offline'}
              />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span
                className={`font-mono text-[11px] font-semibold ${
                  isLocatorFull ? 'text-danger' : 'text-ink-secondary'
                }`}
              >
                Capacity: {usedCapacity} / {maxCapacity}
              </span>
              {isLocatorFull && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  Full
                </span>
              )}
              {locator.description && (
                <span className="text-[11px] text-ink-secondary line-clamp-1">
                  · {locator.description}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* QR View button */}
          <button
            type="button"
            onClick={() => navigate(`/locators/${locator.id}/qr`)}
            className="flex h-10 items-center gap-1 px-3 rounded-xl border border-border bg-white text-ink-secondary hover:text-ink active:scale-95 text-xs font-semibold"
            title="Open QR Viewer"
          >
            <span className="material-symbols-rounded text-base">qr_code</span>
            <span>QR</span>
          </button>
        </div>
      </header>

      {/* Validation / Scan Error Banner */}
      {scanError && (
        <div className="mx-4 mt-3 rounded-2xl bg-danger-light p-4 border border-danger/30 animate-fade-in">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2 text-danger font-bold text-sm">
              <span className="material-symbols-rounded text-xl">error</span>
              <span>Scan Validation Error</span>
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
            Expected format: PART or PART.QTY (1 Part Number = 1 QR Code)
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
              : scanToast.kind === 'duplicate'
              ? 'border-danger/30 bg-danger-light text-danger'
              : 'border-primary/30 bg-primary-50 text-primary-700'
          }`}
        >
          <div className="flex items-start gap-2">
            <span className="material-symbols-rounded text-lg">
              {scanToast.kind === 'success'
                ? 'check_circle'
                : scanToast.kind === 'duplicate'
                ? 'error'
                : 'info'}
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
                {pendingQueue.length} items pending sync
              </span>
            </div>
            <button
              type="button"
              onClick={retryPendingScans}
              className="flex items-center gap-1 rounded-xl bg-warning px-3 py-1.5 text-xs font-semibold text-white active:scale-95 shadow-xs"
            >
              <span className="material-symbols-rounded text-sm">sync</span>
              Sync Now
            </button>
          </div>
        </section>
      )}

      {/* Items List */}
      <main className="px-4 pt-2 flex-1">
        <div className="flex items-center justify-between pb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Items ({items.length})
          </h2>
        </div>

        {items.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center text-center p-6 rounded-2xl border border-dashed border-[#CBD5E1] bg-white">
            <span className="material-symbols-outlined text-3xl text-[#94A3B8]">
              qr_code_scanner
            </span>
            <h3 className="mt-2 text-sm font-bold text-[#0F172A]">Empty</h3>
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
                      {manual ? 'Manual entry' : (item.unique_id ?? 'Canonical Part QR')}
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
                        By: {item.user_name}
                        {item.user_nik ? ` · ${item.user_nik}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Right: Qty Display & Move Action */}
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
                    {mode === 'move' && (
                      <button
                        type="button"
                        onClick={() => openMoveModal(item)}
                        className="rounded-xl bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 active:scale-95 transition"
                      >
                        Move
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>

      {/* Fixed Bottom Action Buttons */}
      <footer className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-white px-4 py-3 shadow-lg">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={isCameraActive ? stopCamera : startCamera}
            className="btn-secondary w-full"
          >
            <span className="material-symbols-rounded text-lg">photo_camera</span>
            {mode === 'move' ? 'Scan Item QR to Move' : 'Scan QR Code'}
          </button>

          {mode === 'in' && (
            <button
              type="button"
              onClick={() => setIsManualModalOpen(true)}
              className="btn-secondary w-full"
            >
              <span className="material-symbols-rounded text-lg">edit_note</span>
              Add Manual Item
            </button>
          )}

          <button
            type="button"
            disabled={items.length === 0}
            onClick={() =>
              navigate(`/locators/${locator.id}/qr`, {
                state: { items, locatorCode: locator.code },
              })
            }
            className="btn-primary w-full"
          >
            <span className="material-symbols-rounded text-lg">qr_code_2</span>
            QR Labels
          </button>
        </div>
      </footer>

      <AddManualItemModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        onSubmit={handleAddManualItem}
      />

      {moveState && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-xl animate-slide-up"
            role="dialog"
            aria-modal="true"
            aria-label="Move Stock"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h2 className="text-base font-bold text-ink">Move Stock</h2>
                <p className="font-mono text-xs text-ink-secondary">
                  {moveState.item.item_name} (Available: {moveState.item.qty} pcs)
                </p>
              </div>
              <button
                type="button"
                disabled={moveState.busy}
                onClick={() => setMoveState(null)}
                className="rounded-full p-2 text-ink-secondary hover:bg-surface-muted"
              >
                <span className="material-symbols-rounded text-xl">close</span>
              </button>
            </div>

            {moveState.error && (
              <div className="mt-3 rounded-xl bg-danger-light px-3 py-2 text-xs font-semibold text-danger flex items-center gap-1.5">
                <span className="material-symbols-rounded text-base">error</span>
                <span>{moveState.error}</span>
              </div>
            )}

            <form onSubmit={handleConfirmMove} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
                  Source Locator
                </label>
                <div className="rounded-xl border border-border bg-surface-muted px-3 py-2 font-mono text-sm font-bold text-ink">
                  {locator.code}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
                  Destination Locator
                </label>
                <select
                  value={moveState.toLocatorId}
                  disabled={moveState.busy || destinationLocators.length === 0}
                  onChange={(e) =>
                    setMoveState((prev) =>
                      prev ? { ...prev, toLocatorId: e.target.value, error: null } : prev
                    )
                  }
                  className="input-field font-mono text-sm font-semibold"
                >
                  {destinationLocators.length === 0 ? (
                    <option value="">No other locators available</option>
                  ) : (
                    destinationLocators.map((dest) => (
                      <option key={dest.id} value={dest.id}>
                        {dest.code} ({dest.used_capacity} / {dest.max_capacity}
                        {dest.available_capacity <= 0 ? ' - Full' : ''})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
                  Quantity to Move
                </label>
                <input
                  type="number"
                  min={1}
                  max={moveState.item.qty}
                  step={1}
                  value={moveState.qty}
                  disabled={moveState.busy}
                  onChange={(e) =>
                    setMoveState((prev) =>
                      prev ? { ...prev, qty: e.target.value, error: null } : prev
                    )
                  }
                  className="input-field font-mono font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={moveState.note}
                  disabled={moveState.busy}
                  onChange={(e) =>
                    setMoveState((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                  }
                  placeholder="Optional relocation note"
                  className="input-field"
                />
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  disabled={moveState.busy}
                  onClick={() => setMoveState(null)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={moveState.busy || destinationLocators.length === 0}
                  className="btn-primary flex-1"
                >
                  {moveState.busy ? 'Moving...' : 'Confirm Move'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
