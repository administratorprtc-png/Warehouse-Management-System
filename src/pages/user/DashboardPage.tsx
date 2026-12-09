import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { useAuth } from '../../contexts/AuthContext'
import {
  createPendingScan,
  findStockByPart,
  getLocatorByCode,
  getPartsMaster,
  submitPendingScan,
} from '../../lib/api'
import { formatScan, parseDirective, type ParseVersion } from '../../lib/parser'
import { resolveDirective, type ScanSessionState } from '../../lib/scanFlow'
import { getMdDate, isExpired, formatMdDate } from '../../lib/md'
import { playSuccessBeep, playErrorTone, playDuplicateBuzz } from '../../lib/audio'
import { ScanInputBar } from '../../components/ScanInputBar'

interface ScannedOutItem {
  id: string
  name: string
  part: string
  locator: string
  locatorId: string
  parseVersion: ParseVersion
  pendingId: string | null
  qty: number
  partCode: string
  isExpired: boolean
  mdDate: string | null
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const today = new Date()
  const isDesktop = user?.role === 'user-desktop'

  // Redirect admin directly to admin dashboard
  useEffect(() => {
    if (user?.isAdmin) {
      navigate('/admin', { replace: true })
    }
  }, [user, navigate])

  // 1 = Transactions, 2 = Scan OUT, 3 = Profile
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1)

  // ─── STATE SCAN OUT ───────────────────────────────────────────────
  const [queue, setQueue] = useState<ScannedOutItem[]>([])
  const queueRef = useRef<ScannedOutItem[]>(queue)
  useEffect(() => {
    queueRef.current = queue
  }, [queue])

  const [scanSession, setScanSession] = useState<ScanSessionState>({
    locator: null,
  })
  const scanSessionRef = useRef(scanSession)
  useEffect(() => {
    scanSessionRef.current = scanSession
  }, [scanSession])

  const [isCameraActive, setIsCameraActive] = useState(false)
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<string | null>(null)

  // Scanner state (Identical to LocatorPage)
  const [scanToast, setScanToast] = useState<{
    kind: 'success' | 'duplicate' | 'error'
    text: string
  } | null>(null)
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Hardware wedge scanner refs (Identical to LocatorPage)
  const scanInputRef = useRef<HTMLInputElement>(null)
  const lastScanTimeRef = useRef<number>(0)
  const lastScanCodeRef = useRef<string>('')
  const isProcessingRef = useRef<boolean>(false)

  // Camera scanner ref
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)
  const scannerContainerId = 'stitch-camera-viewfinder'

  const showScanToast = (kind: 'success' | 'duplicate' | 'error', text: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setScanToast({ kind, text })
    toastTimerRef.current = setTimeout(() => setScanToast(null), 3500)
  }

  const [knownParts, setKnownParts] = useState<string[]>([])
  const knownPartsRef = useRef<string[]>([])
  useEffect(() => {
    knownPartsRef.current = knownParts
  }, [knownParts])

  useEffect(() => {
    let isCurrent = true
    getPartsMaster()
      .then((parts) => {
        if (isCurrent) setKnownParts(parts.map((part) => part.part))
      })
      .catch((err: unknown) => {
        if (isCurrent) {
          showScanToast(
            'error',
            err instanceof Error ? err.message : 'Failed to load parts master'
          )
        }
      })
    return () => {
      isCurrent = false
    }
  }, [])

  // Stop camera on tab switch
  useEffect(() => {
    if (activeTab !== 2) {
      if (html5QrCodeRef.current?.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {})
      }
      try {
        html5QrCodeRef.current?.clear()
      } catch {}
      html5QrCodeRef.current = null
      setIsCameraActive(false)
    }
  }, [activeTab])

  // Stop camera on unmount
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current?.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {})
      }
      try {
        html5QrCodeRef.current?.clear()
      } catch {}
      html5QrCodeRef.current = null
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Auto dismiss feedback banner
  useEffect(() => {
    if (actionFeedback) {
      const timer = setTimeout(() => setActionFeedback(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [actionFeedback])

  // Keep input focused for continuous hardware scanning on Tab 2 (Identical to LocatorPage)
  useEffect(() => {
    if (activeTab === 2 && !isCameraActive && !isSubmitModalOpen && !isLogoutModalOpen) {
      scanInputRef.current?.focus()
    }
  }, [activeTab, isCameraActive, isSubmitModalOpen, isLogoutModalOpen, queue])

  // Keep input focused when user clicks anywhere on Tab 2 (unless clicking buttons/inputs)
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      if (activeTab !== 2 || isCameraActive || isSubmitModalOpen || isLogoutModalOpen) return
      const target = e.target as HTMLElement | null
      if (target?.closest('button, a, input, select, textarea, [role="button"]')) return
      scanInputRef.current?.focus()
    }
    window.addEventListener('click', handleGlobalClick)
    return () => window.removeEventListener('click', handleGlobalClick)
  }, [activeTab, isCameraActive, isSubmitModalOpen, isLogoutModalOpen])

  // Process Item Scan (Both from wedge scanner & camera)
  const processScanCode = useCallback(
    async (rawText: string) => {
      const now = Date.now()
      const trimmed = rawText.trim()
      if (!trimmed) return

      if (
        trimmed === lastScanCodeRef.current &&
        now - lastScanTimeRef.current < 1000
      ) {
        return
      }
      lastScanTimeRef.current = now
      lastScanCodeRef.current = trimmed

      if (isProcessingRef.current) return
      isProcessingRef.current = true

      try {
        const resolution = resolveDirective(
          scanSessionRef.current,
          parseDirective(trimmed, knownPartsRef.current)
        )

        if (resolution.kind === 'locator') {
          setScanSession(resolution.state)
          playSuccessBeep()
          showScanToast('success', resolution.message)
          return
        }

        if (resolution.kind === 'blocked') {
          playErrorTone()
          showScanToast('error', resolution.message)
          return
        }

        const item = resolution.item
        const isDuplicate = queueRef.current.some(
          (queued) => queued.part.toUpperCase() === item.item_name.toUpperCase()
        )
        if (isDuplicate) {
          playDuplicateBuzz()
          showScanToast('duplicate', `${item.item_name} is already in the queue!`)
          return
        }

        const locatorRecord = await getLocatorByCode(resolution.locator)
        if (!locatorRecord) {
          playErrorTone()
          showScanToast('error', `Locator "${resolution.locator}" was not found.`)
          return
        }

        const itemRecord = await findStockByPart(locatorRecord.id, item.item_name)
        if (!itemRecord) {
          playErrorTone()
          showScanToast(
            'error',
            `Part "${item.item_name}" is not in stock in locator ${resolution.locator}.`
          )
          return
        }

        const partCode = formatScan(item)
        const expired = isExpired(itemRecord, today)
        const itemMd = getMdDate(itemRecord, today)
        let pendingId: string | null = null
        let pendingStoredLocally = false

        try {
          pendingId = await createPendingScan({
            locator: resolution.locator,
            locatorId: locatorRecord.id,
            part: item.item_name,
            description: itemRecord.item_name,
            qty: item.qty,
            partCode,
            parseVersion: resolution.parseVersion,
          })
        } catch {
          pendingStoredLocally = true
        }

        const newItem: ScannedOutItem = {
          id: itemRecord.id,
          name: itemRecord.item_name,
          part: item.item_name,
          locator: resolution.locator,
          locatorId: locatorRecord.id,
          parseVersion: resolution.parseVersion,
          pendingId,
          qty: item.qty,
          partCode,
          isExpired: expired,
          mdDate: formatMdDate(itemMd),
        }

        setQueue((prev) => [newItem, ...prev])
        if (pendingStoredLocally) {
          playErrorTone()
          showScanToast('error', `Pending scan for ${item.item_name} saved locally for retry`)
        } else {
          playSuccessBeep()
          showScanToast('success', `${newItem.name} (${newItem.qty} pcs) → ${resolution.locator}`)
        }
      } catch (err: unknown) {
        playErrorTone()
        showScanToast('error', err instanceof Error ? err.message : 'Failed to process scan.')
      } finally {
        isProcessingRef.current = false
        scanInputRef.current?.focus()
      }
    },
    [today]
  )

  // Camera controls (Identical to LocatorPage system)
  const startCamera = async () => {
    setIsCameraActive(true)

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

        const scanner = new Html5Qrcode(scannerContainerId)
        html5QrCodeRef.current = scanner
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            processScanCode(decodedText)
            stopCamera()
          },
          () => {}
        )
      } catch (err: any) {
        console.error('Camera start error:', err)
        setIsCameraActive(false)
        playErrorTone()
        showScanToast('error', 'Camera could not be accessed. Ensure camera permission is granted.')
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
      scanInputRef.current?.focus()
    }
  }

  // Remove single item from queue
  const removeItem = (index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index))
  }

  // Batch submit to database
  const confirmSubmitOut = async () => {
    if (queue.length === 0) return
    setIsSubmitting(true)
    const workingQueue = [...queue]
    const succeededIndexes: number[] = []

    try {
      for (let idx = 0; idx < workingQueue.length; idx += 1) {
        const item = workingQueue[idx]
        try {
          let pendingId = item.pendingId
          if (!pendingId) {
            pendingId = await createPendingScan({
              locator: item.locator,
              locatorId: item.locatorId,
              part: item.part,
              description: item.name,
              qty: item.qty,
              partCode: item.partCode,
              parseVersion: item.parseVersion,
            })
            workingQueue[idx] = { ...item, pendingId }
          }
          await submitPendingScan(pendingId)
          succeededIndexes.push(idx)
        } catch (err: unknown) {
          setQueue(workingQueue)
          playErrorTone()
          showScanToast(
            'error',
            `Failed to submit ${item.name}: ${err instanceof Error ? err.message : 'Failed to save to database.'} The queue has been kept.`
          )
          return
        }
      }

      const remaining = workingQueue.filter((_, idx) => !succeededIndexes.includes(idx))
      setQueue(remaining)
      if (remaining.length === 0) setIsSubmitModalOpen(false)
      playSuccessBeep()
      showScanToast(
        'success',
        `${succeededIndexes.length} item${succeededIndexes.length === 1 ? '' : 's'} submitted!`
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  // Helper avatar initials
  const initials = user?.name
    ? user.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()
    : 'DA'

  return (
    <div
      className={`h-screen w-full bg-[#F8FAFC] text-[#0F172A] antialiased flex flex-col fixed inset-0 ${activeTab === 2 ? 'overflow-y-auto' : 'overflow-hidden'
        }`}
    >
      {/* Hidden input keeps the hardware wedge scanner connected (regular users) */}
      {!isDesktop && (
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
              if (value.trim()) processScanCode(value)
            }
          }}
        />
      )}

      {/* Scan result popup (Identical to LocatorPage) */}
      {scanToast && (
        <div
          role="status"
          className={`fixed inset-x-4 top-[70px] z-50 mx-auto max-w-sm animate-fade-in rounded-2xl border p-3.5 text-xs font-semibold shadow-lg ${
            scanToast.kind === 'success'
              ? 'border-success/30 bg-success-light text-success'
              : scanToast.kind === 'duplicate'
              ? 'border-warning/30 bg-warning-light text-warning'
              : 'border-danger/30 bg-danger-light text-danger'
          }`}
        >
          <div className="flex items-start gap-2">
            <span className="material-symbols-rounded text-lg shrink-0">
              {scanToast.kind === 'success'
                ? 'check_circle'
                : scanToast.kind === 'duplicate'
                ? 'warning'
                : 'error'}
            </span>
            <span className="font-mono break-all">{scanToast.text}</span>
          </div>
        </div>
      )}

      {/* ─── Top App Bar ─── */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-20 px-4 py-3.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-md bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">warehouse</span>
            </div>
            <h1 className="font-bold text-[16px] text-[#0F172A] truncate">
              Warehouse Management System
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-[#DBEAFE] text-[#1E3A8A] font-mono text-[11px] font-semibold whitespace-nowrap">
              {user?.nik || 'MG057'}
            </span>
            <span
              className="w-3 h-3 rounded-full bg-[#059669] ring-4 ring-[#D1FAE5]"
              aria-label="Online"
            />
          </div>
        </div>
      </header>

      {/* ─── Feedback Pill ─── */}
      {actionFeedback && (
        <div className="mx-4 mt-3 p-3 bg-[#DBEAFE] text-[#1E3A8A] rounded-lg border border-[#1E3A8A]/20 flex items-center gap-2.5 text-[14px] font-semibold animate-fadeIn shadow-sm shrink-0">
          <span className="material-symbols-outlined text-[18px] text-[#1E3A8A] shrink-0">
            check_circle
          </span>
          <span className="truncate">{actionFeedback}</span>
        </div>
      )}

      {/* ─── Main Content ─── */}
      <main
        className={`flex-1 px-4 py-5 max-w-lg w-full mx-auto ${activeTab === 2
          ? 'flex flex-col gap-4 pb-44'
          : 'flex flex-col justify-center gap-5 pb-24 overflow-hidden'
          }`}
      >
        {/* ============================================================== */}
        {/* PAGE 1: TRANSACTIONS (3 TACTILE CARDS CENTERED & NO-SCROLL)     */}
        {/* ============================================================== */}
        {activeTab === 1 && (
          <div className="flex flex-col gap-4 w-full animate-fadeIn my-auto">
            {/* 3 Clean Tactile Transaction Cards (Centered) */}
            <section aria-label="Transactions" className="flex flex-col gap-3.5">
              {/* 1. IN — Stock In */}
              <button
                type="button"
                onClick={() => navigate('/locators?mode=in')}
                className="w-full min-h-[80px] bg-white border border-[#CBD5E1] hover:border-[#1E3A8A] active:scale-[0.98] rounded-xl px-4 py-4 flex items-center justify-between gap-3 text-left transition-all shadow-xs"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[24px]">input</span>
                  </div>
                  <span className="font-bold text-[16px] text-[#0F172A] truncate">
                    IN
                  </span>
                </div>
                <span className="material-symbols-outlined text-[22px] text-[#1E3A8A] shrink-0">
                  chevron_right
                </span>
              </button>

              {/* 2. MOVE — Relocation */}
              <button
                type="button"
                onClick={() => navigate('/locators?mode=move')}
                className="w-full min-h-[80px] bg-white border border-[#CBD5E1] hover:border-[#1E3A8A] active:scale-[0.98] rounded-xl px-4 py-4 flex items-center justify-between gap-3 text-left transition-all shadow-xs"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[24px]">swap_horiz</span>
                  </div>
                  <span className="font-bold text-[16px] text-[#0F172A] truncate">
                    MOVE
                  </span>
                </div>
                <span className="material-symbols-outlined text-[22px] text-[#1E3A8A] shrink-0">
                  chevron_right
                </span>
              </button>

              {/* 3. OUT — Stock Out */}
              <button
                type="button"
                onClick={() => setActiveTab(2)}
                className="w-full min-h-[80px] bg-white border border-[#CBD5E1] hover:border-[#1E3A8A] active:scale-[0.98] rounded-xl px-4 py-4 flex items-center justify-between gap-3 text-left transition-all shadow-xs"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[24px]">output</span>
                  </div>
                  <span className="font-bold text-[16px] text-[#0F172A] truncate">
                    OUT
                  </span>
                </div>
                <span className="material-symbols-outlined text-[22px] text-[#1E3A8A] shrink-0">
                  chevron_right
                </span>
              </button>
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 2: SCAN OUT (SCROLLABLE & CAMERA AT BOTTOM LIKE IN)       */}
        {/* ============================================================== */}
        {activeTab === 2 && (
          <div className="flex flex-col gap-4 animate-fadeIn">
            {/* Live Scanned Items Queue */}
            <section aria-label="Scan OUT Queue" className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-bold text-[16px] text-[#0F172A]">
                  Outbound Queue
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1E3A8A] text-[12px] font-semibold tabular-nums">
                  {queue.length} Items
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 px-1">
                <span className="px-2.5 py-1 rounded-full bg-white border border-[#CBD5E1] font-mono text-[11px] text-[#1E3A8A]">
                  Locator: {scanSession.locator ?? '-'}
                </span>
                {!scanSession.locator && (
                  <span className="text-[11px] text-[#475569]">Scan a locator before scanning item tickets</span>
                )}
              </div>

              <div id="queue-list" className="flex flex-col gap-3">
                {queue.length === 0 ? (
                  <div className="bg-white border border-dashed border-[#CBD5E1] rounded-xl p-8 text-center">
                    <p className="text-[14px] font-semibold text-[#475569]">
                      Queue is empty
                    </p>
                  </div>
                ) : (
                  queue.map((item, idx) => (
                    <article
                      key={`${item.id}-${idx}`}
                      className={`${item.isExpired
                        ? 'bg-[#FEE2E2] border-[#DC2626]/40'
                        : 'bg-white border-[#CBD5E1]'
                        } border rounded-xl p-3.5 flex items-start justify-between gap-2.5 shadow-xs`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className={`font-bold text-[15px] ${item.isExpired ? 'text-[#991B1B]' : 'text-[#0F172A]'
                              } truncate`}
                          >
                            {item.name}
                          </h3>
                          {item.isExpired && (
                            <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] border border-[#D97706]/40 text-[11px] font-semibold whitespace-nowrap">
                              MD
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1] font-mono text-[11px] text-[#1E3A8A] whitespace-nowrap">
                            {item.locator}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#DBEAFE] text-[#1E3A8A] font-mono text-[11px] font-semibold whitespace-nowrap">
                            {item.qty} pcs
                          </span>
                        </div>

                        <p
                          className={`font-mono text-[11px] ${item.isExpired ? 'text-[#991B1B]' : 'text-[#475569]'
                            } mt-1.5 truncate`}
                        >
                          {item.partCode}
                        </p>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => removeItem(idx)}
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${item.isExpired ? 'text-[#991B1B]' : 'text-[#475569]'
                          } hover:bg-[#F8FAFC] shrink-0`}
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </article>
                  ))
                )}
              </div>
            </section>

            {/* Camera viewfinder (Persistent in DOM on Tab 2, toggled via CSS just like LocatorPage) */}
            <section
              className={`fixed inset-x-0 bottom-[132px] z-40 px-4 ${
                isCameraActive ? 'block' : 'hidden'
              }`}
            >
              <div className="relative overflow-hidden rounded-2xl bg-black p-2 shadow-lg max-w-sm mx-auto">
                <div id={scannerContainerId} className="w-full min-h-[220px]" />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute top-3 right-3 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-sm z-10 hover:bg-black/80"
                >
                  <span className="material-symbols-rounded text-lg">close</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 3: USER PROFILE                                          */}
        {/* ============================================================== */}
        {activeTab === 3 && (
          <div className="flex flex-col gap-4 w-full animate-fadeIn my-auto">
            {/* Profile Identity Card */}
            <section
              aria-label="Identity"
              className="bg-white border border-[#CBD5E1] rounded-xl p-5 flex flex-col items-center text-center gap-3 shadow-xs"
            >
              <div className="w-16 h-16 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center font-bold text-[24px]">
                {initials}
              </div>

              <div className="flex flex-col items-center gap-0.5">
                <h2 className="font-bold text-[20px] text-[#0F172A]">
                  {user?.name || 'Dani'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F8FAFC] border border-[#CBD5E1] font-mono text-[11px] text-[#475569]">
                  {user?.nik || 'MG057'}
                </span>
              </div>

              <div className="px-3 py-1 rounded-full bg-[#D1FAE5] text-[#065F46] text-[11px] font-semibold flex items-center gap-1.5">
                <span
                  className="material-symbols-outlined text-[14px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  verified_user
                </span>
                <span>Active</span>
              </div>
            </section>

            {/* System Info List */}
            <section
              aria-label="System"
              className="bg-white border border-[#CBD5E1] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden shadow-xs"
            >
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    warehouse
                  </span>
                  <span className="font-semibold text-[13px] text-[#0F172A]">
                    Cikarang Plant
                  </span>
                </div>
                <span className="text-[11px] text-[#475569]">Facility</span>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    wifi
                  </span>
                  <span className="font-semibold text-[13px] text-[#0F172A]">
                    Online
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    info
                  </span>
                  <span className="font-mono text-[11px] text-[#0F172A]">v0.1.0</span>
                </div>
                <span className="text-[11px] text-[#475569]">Version</span>
              </div>
            </section>

            {/* Logout Action */}
            <button
              type="button"
              onClick={() => setIsLogoutModalOpen(true)}
              className="w-full h-11 px-4 py-2.5 bg-[#FEE2E2] text-[#991B1B] border border-[#DC2626]/40 rounded-xl font-semibold text-[13px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </main>

      {/* Fixed Bottom Actions for Tab 2 (Scan OUT) */}
      {activeTab === 2 && (
        <div className="fixed bottom-14 inset-x-0 bg-white/95 backdrop-blur-sm border-t border-[#E2E8F0] px-4 py-2.5 z-30 flex flex-col gap-2">
          {isDesktop ? (
            /* Hand scanner bar (user-desktop) */
            <ScanInputBar
              onScan={processScanCode}
              placeholder="Scan locator / item QR…"
              disabled={isSubmitModalOpen || isLogoutModalOpen}
            />
          ) : (
            /* Camera Button at Bottom (regular users) */
            <button
              type="button"
              onClick={isCameraActive ? stopCamera : startCamera}
              className="w-full h-11 px-4 bg-[#F8FAFC] border border-[#CBD5E1] text-[#1E3A8A] rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 active:bg-[#E2E8F0] shadow-2xs"
            >
              <span className="material-symbols-outlined text-[18px]">photo_camera</span>
              <span>{isCameraActive ? 'Close Camera' : 'Scan QR Code'}</span>
            </button>
          )}

          {/* Batch Submit Button when items are queued */}
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => setIsSubmitModalOpen(true)}
              className="w-full h-11 px-4 bg-[#1E3A8A] text-white rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                cloud_upload
              </span>
              <span>SUBMIT ({queue.length})</span>
            </button>
          )}
        </div>
      )}

      {/* ─── Bottom Navigation Bar (Stitch Match) ─── */}
      <nav
        aria-label="Main Navigation"
        className="fixed bottom-0 inset-x-0 bg-white border-t border-[#E2E8F0] z-30 px-2 py-1.5 shrink-0"
      >
        <div className="grid grid-cols-3 gap-1 max-w-lg mx-auto">
          {/* Tab 1: Transactions */}
          <button
            type="button"
            onClick={() => setActiveTab(1)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${activeTab === 1
              ? 'bg-[#DBEAFE]/60 text-[#1E3A8A]'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
          >
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ fontVariationSettings: activeTab === 1 ? "'FILL' 1" : "'FILL' 0" }}
            >
              dashboard
            </span>
            <span className="text-[11px] font-semibold">Transactions</span>
          </button>

          {/* Tab 2: Scan OUT */}
          <button
            type="button"
            onClick={() => setActiveTab(2)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${activeTab === 2
              ? 'bg-[#DBEAFE]/60 text-[#1E3A8A]'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
          >
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ fontVariationSettings: activeTab === 2 ? "'FILL' 1" : "'FILL' 0" }}
            >
              barcode_scanner
            </span>
            <span className="text-[11px] font-semibold">Scan OUT</span>
          </button>

          {/* Tab 3: Profile */}
          <button
            type="button"
            onClick={() => setActiveTab(3)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${activeTab === 3
              ? 'bg-[#DBEAFE]/60 text-[#1E3A8A]'
              : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
          >
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ fontVariationSettings: activeTab === 3 ? "'FILL' 1" : "'FILL' 0" }}
            >
              person
            </span>
            <span className="text-[11px] font-semibold">Profile</span>
          </button>
        </div>
      </nav>

      {/* ─── Submit Confirmation Modal ─── */}
      {isSubmitModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#CBD5E1] rounded-xl w-full max-w-sm p-5 flex flex-col gap-4 shadow-xl animate-scaleUp">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">cloud_upload</span>
              </div>
              <h3 className="font-bold text-[16px] text-[#0F172A]">
                Submit {queue.length} item{queue.length > 1 ? 's' : ''}?
              </h3>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSubmitModalOpen(false)}
                className="h-11 px-4 bg-white border border-[#CBD5E1] text-[#0F172A] rounded-lg text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={confirmSubmitOut}
                className="h-11 px-4 bg-[#1E3A8A] text-white rounded-lg text-[14px] font-semibold disabled:opacity-50"
              >
                {isSubmitting ? 'Submitting...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Logout Confirmation Modal ─── */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#CBD5E1] rounded-xl w-full max-w-sm p-5 flex flex-col gap-4 shadow-xl animate-scaleUp">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">logout</span>
              </div>
              <h3 className="font-bold text-[16px] text-[#0F172A]">Sign Out?</h3>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="h-11 px-4 bg-white border border-[#CBD5E1] text-[#0F172A] rounded-lg text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLogoutModalOpen(false)
                  signOut()
                }}
                className="h-11 px-4 bg-[#DC2626] text-white rounded-lg text-[14px] font-semibold"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
