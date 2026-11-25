import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { CrispQRCode } from '../components/CrispQRCode'
import { LinearBarcode } from '../components/LinearBarcode'
import { getItemsByLocator, getLocatorById, type Item } from '../lib/api'
import { formatScan } from '../lib/parser'
import {
  EXPIRED_LABEL,
  formatMdDate,
  getMdDate,
  isExpired,
  isManualItem,
} from '../lib/md'
import { useToday } from '../hooks/useToday'
import { ProfileButton } from '../components/ProfileDrawer'

interface GalleryState {
  items: Item[]
  locatorCode: string
}

export function QRPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const snapshot = location.state as GalleryState | null
  const today = useToday()

  const [items, setItems] = useState<Item[]>(snapshot?.items ?? [])
  const [locatorCode, setLocatorCode] = useState(snapshot?.locatorCode ?? '')
  const [isLoading, setIsLoading] = useState(!snapshot?.items)
  const [error, setError] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)

  const scrollerRef = useRef<HTMLDivElement>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const targetIndexRef = useRef(0)
  const scrollSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (snapshot?.items) return
    let isCurrent = true

    async function load() {
      if (!id) return
      try {
        const [locator, list] = await Promise.all([
          getLocatorById(id),
          getItemsByLocator(id),
        ])
        if (!isCurrent) return
        if (!locator) {
          setError('Lokator tidak ditemukan')
          return
        }
        setLocatorCode(locator.code)
        setItems(list)
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (isCurrent) setError(err?.message || 'Gagal memuat QR')
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }

    load()
    return () => {
      isCurrent = false
    }
  }, [id, snapshot])

  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const requestLock = async () => {
      if (cancelled || typeof navigator.wakeLock === 'undefined') return
      try {
        sentinel = await navigator.wakeLock.request('screen')
      } catch {
        sentinel = null
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') requestLock()
    }

    requestLock()
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibility)
      sentinel?.release().catch(() => {})
    }
  }, [])

  const goTo = useCallback(
    (index: number) => {
      const scroller = scrollerRef.current
      if (!scroller || items.length === 0) return
      const next = Math.max(0, Math.min(items.length - 1, index))
      targetIndexRef.current = next
      setActiveIndex(next)
      scroller.scrollTo({ left: next * scroller.clientWidth, behavior: 'smooth' })
    },
    [items.length]
  )

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0]
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goTo(targetIndexRef.current + (dx < 0 ? 1 : -1))
    }
  }

  const handleScroll = () => {
    const scroller = scrollerRef.current
    if (!scroller || scroller.clientWidth === 0) return
    if (scrollSyncTimerRef.current) clearTimeout(scrollSyncTimerRef.current)
    scrollSyncTimerRef.current = setTimeout(() => {
      const index = Math.round(scroller.scrollLeft / scroller.clientWidth)
      targetIndexRef.current = index
      setActiveIndex(index)
    }, 150)
  }

  useEffect(() => {
    return () => {
      if (scrollSyncTimerRef.current) clearTimeout(scrollSyncTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault()
        goTo(targetIndexRef.current + 1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goTo(targetIndexRef.current - 1)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [goTo])

  const handleBack = () => {
    if (id) navigate(`/lokator/${id}`)
    else navigate('/')
  }

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-white">
        <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
          progress_activity
        </span>
      </div>
    )
  }

  if (error || items.length === 0) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-white p-6 text-center">
        <span className="material-symbols-rounded text-4xl text-ink-muted">
          qr_code_2
        </span>
        <h2 className="mt-2 text-sm font-bold text-ink">
          {error || 'Belum Ada Item untuk Dibuatkan QR'}
        </h2>
        <button type="button" onClick={handleBack} className="btn-primary mt-4">
          Kembali
        </button>
      </div>
    )
  }

  return (
    <div
      className="flex h-screen select-none flex-col overflow-hidden bg-white"
      style={{
        touchAction: 'pan-y',
        overscrollBehavior: 'contain',
        WebkitTouchCallout: 'none',
      }}
    >
      <header className="z-30 flex shrink-0 items-center gap-3 border-b border-border bg-white px-4 py-3 shadow-xs">
        <button
          type="button"
          onClick={handleBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink active:scale-95"
          title="Kembali ke daftar item"
        >
          <span className="material-symbols-rounded text-xl">arrow_back</span>
        </button>
        <div>
          <h1 className="text-base font-bold text-ink">Label QR</h1>
          <p className="text-xs text-ink-secondary">
            Lokator:{' '}
            <span className="font-mono font-bold text-primary-700">
              {locatorCode}
            </span>
          </p>
        </div>
        <span className="ml-auto font-mono text-sm font-bold text-primary-700">
          {activeIndex + 1}/{items.length}
        </span>
        <ProfileButton />
      </header>

      <div className="shrink-0 border-b border-border bg-white px-4 pt-3 pb-2">
        <div className="card mx-auto max-w-md border border-border p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Locator Barcode
              </span>
              <span className="font-mono text-sm font-bold text-ink">
                {locatorCode}
              </span>
            </div>
            <span className="material-symbols-rounded text-lg text-primary-600">
              barcode
            </span>
          </div>

          <div className="flex justify-center overflow-hidden rounded-xl bg-white p-2">
            <LinearBarcode value={locatorCode} />
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onScroll={handleScroll}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto"
      >
        {items.map((item) => {
          const expired = isExpired(item, today)
          const manual = isManualItem(item)
          const scanUniqueId = manual ? null : item.unique_id
          const mdDateValue = getMdDate(item, today)

          return (
            <section
              key={item.id}
              className="flex h-full w-full shrink-0 snap-start flex-col items-center justify-center overflow-y-auto px-4 py-4"
            >
              <div
                className={`w-full max-w-md rounded-3xl border p-5 shadow-card ${
                  expired ? '!bg-red-50 !border-red-300' : 'border-border bg-white'
                }`}
              >
                <div className="flex items-start justify-between pb-2">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      LOKATOR
                    </span>
                    <span className="font-mono text-sm font-bold text-primary-700">
                      {locatorCode}
                    </span>
                  </div>
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-white shadow-xs ${
                      expired ? 'bg-red-600' : 'bg-primary-600'
                    }`}
                  >
                    <span className="material-symbols-rounded text-base font-bold">
                      {expired ? 'event_busy' : 'check'}
                    </span>
                  </div>
                </div>

                {expired && (
                  <div className="mb-2 flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-100 px-3 py-2 text-xs font-bold text-red-700">
                    <span className="material-symbols-rounded text-base">
                      warning
                    </span>
                    {EXPIRED_LABEL}
                  </div>
                )}

                <div className="flex items-center justify-center py-2">
                  {scanUniqueId ? (
                    <div className="mx-auto aspect-square w-[82vw] max-w-[320px] rounded-xl bg-white p-2">
                      <CrispQRCode
                        payload={formatScan({
                          item_name: item.item_name,
                          qty: item.qty,
                          unique_id: scanUniqueId,
                        })}
                        className="h-full w-full"
                      />
                    </div>
                  ) : (
                    <div className="mx-auto flex aspect-square w-[82vw] max-w-[320px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
                      <span className="material-symbols-rounded text-4xl text-slate-300">
                        qr_code_2
                      </span>
                      <p className="mt-2 text-sm font-bold text-ink">Tanpa QR Scan</p>
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        Item manual tidak memiliki ID unik.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-2 text-center">
                  <h2
                    className={`text-base font-bold tracking-tight ${
                      expired ? 'text-red-800' : 'text-ink'
                    }`}
                  >
                    {item.item_name}
                  </h2>
                  <p className="mt-0.5 font-mono text-xs tracking-wide text-ink-secondary">
                    {item.unique_id ?? 'Tanpa ID unik'}
                  </p>
                  {manual && (
                    <span className="mt-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      Manual
                    </span>
                  )}
                  {mdDateValue && (
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      MD: {formatMdDate(mdDateValue)}
                    </p>
                  )}
                </div>

                <div className="my-4 border-t-2 border-dotted border-border" />

                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-ink-secondary">
                    QTY
                  </span>
                  <span className="font-mono text-sm font-bold text-ink">
                    {item.qty.toLocaleString('id-ID')} pcs
                  </span>
                </div>
              </div>
            </section>
          )
        })}
      </div>

      <footer className="shrink-0 px-4 py-3 text-center">
        <span className="text-xs font-medium text-ink-muted">
          Geser ke samping untuk QR berikutnya
        </span>
      </footer>
    </div>
  )
}
