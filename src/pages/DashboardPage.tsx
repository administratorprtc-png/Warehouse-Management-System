import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { useAuth } from '../contexts/AuthContext'
import { findItemByUniqueId, dispatchItem, Item } from '../lib/api'
import { parseScan } from '../lib/parser'
import { getMdDate, isExpired, formatMdDate } from '../lib/md'
import { playSuccessBeep, playErrorTone, playDuplicateBuzz } from '../lib/audio'

interface ScannedOutItem {
  id: string
  name: string
  locator: string
  qty: number
  uniqueId: string
  isExpired: boolean
  mdDate: string | null
  originalItem: Item
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const today = new Date()

  // Redirect admin langsung ke dashboard admin
  useEffect(() => {
    if (user?.isAdmin) {
      navigate('/admin', { replace: true })
    }
  }, [user, navigate])

  // 1 = Transaksi, 2 = Scan OUT, 3 = Profil
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1)

  // ─── STATE SCAN OUT ───────────────────────────────────────────────
  const [queue, setQueue] = useState<ScannedOutItem[]>([])
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [scanInput, setScanInput] = useState('')
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<string | null>(null)

  const scanInputRef = useRef<HTMLInputElement>(null)
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)
  const scannerContainerId = 'stitch-camera-viewfinder'

  // Auto-focus input on tab 2
  useEffect(() => {
    if (activeTab === 2) {
      scanInputRef.current?.focus()
    }
  }, [activeTab, isCameraActive])

  // Stop camera on unmount or tab switch
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {})
      }
    }
  }, [activeTab])

  // Auto dismiss feedback banner
  useEffect(() => {
    if (actionFeedback) {
      const timer = setTimeout(() => setActionFeedback(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [actionFeedback])

  // Process Item Scan (Both from wedge input & camera)
  const processScanCode = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim()
      if (!trimmed) return

      const parsed = parseScan(trimmed)
      const targetUniqueId = parsed.ok ? parsed.value.unique_id : trimmed

      // Cek duplikat di antrean lokal saat ini
      const isDuplicate = queue.some(
        (it) => it.uniqueId.toUpperCase() === targetUniqueId.toUpperCase()
      )
      if (isDuplicate) {
        playDuplicateBuzz()
        setActionFeedback(`Item ${targetUniqueId} sudah di antrean!`)
        return
      }

      try {
        const itemRecord = await findItemByUniqueId(targetUniqueId)
        if (!itemRecord) {
          playErrorTone()
          setActionFeedback(`ID "${targetUniqueId}" tidak ditemukan.`)
          return
        }

        const expired = isExpired(itemRecord, today)
        const itemMd = getMdDate(itemRecord, today)

        const newItem: ScannedOutItem = {
          id: itemRecord.id,
          name: itemRecord.item_name,
          locator: itemRecord.locators?.code || '—',
          qty: itemRecord.qty,
          uniqueId: itemRecord.unique_id || targetUniqueId,
          isExpired: expired,
          mdDate: formatMdDate(itemMd),
          originalItem: itemRecord,
        }

        playSuccessBeep()
        setQueue((prev) => [newItem, ...prev])
        setActionFeedback(`${newItem.name} ditambahkan (${newItem.qty} pcs)`)
      } catch (err: any) {
        playErrorTone()
        setActionFeedback(err.message || 'Gagal memproses item.')
      }
    },
    [queue, today]
  )

  // Camera toggle
  const toggleCamera = async () => {
    if (isCameraActive) {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        try {
          await html5QrCodeRef.current.stop()
        } catch {}
      }
      setIsCameraActive(false)
    } else {
      setIsCameraActive(true)
      setTimeout(async () => {
        try {
          const qrCode = new Html5Qrcode(scannerContainerId)
          html5QrCodeRef.current = qrCode
          await qrCode.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 220, height: 220 } },
            (decodedText) => {
              processScanCode(decodedText)
            },
            () => {}
          )
        } catch {
          setIsCameraActive(false)
          playErrorTone()
          setActionFeedback('Kamera tidak dapat diakses.')
        }
      }, 50)
    }
  }

  // Remove single item from queue
  const removeItem = (index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index))
  }

  // Handle Form submit
  const handleInputSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!scanInput.trim()) return
    processScanCode(scanInput)
    setScanInput('')
  }

  // Batch submit to database
  const confirmSubmitOut = async () => {
    if (queue.length === 0) return
    setIsSubmitting(true)
    try {
      for (const item of queue) {
        await dispatchItem({
          itemId: item.id,
          qty: item.qty,
          note: item.isExpired ? 'Keluar (MD Warning)' : 'Keluar normal',
        })
      }
      playSuccessBeep()
      setQueue([])
      setIsSubmitModalOpen(false)
      setActionFeedback('Pengeluaran berhasil disubmit!')
    } catch (err: any) {
      playErrorTone()
      setActionFeedback(err.message || 'Gagal menyimpan ke database.')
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
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased flex flex-col pb-24">
      {/* ─── Top App Bar ─── */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-20 px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-md bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">checklist</span>
            </div>
            <h1 className="font-bold text-[16px] text-[#0F172A] truncate">
              Locator List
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

        {/* Input Barcode Khusus Saat Tab 2 (Scan OUT) Aktif */}
        {activeTab === 2 && (
          <div className="mt-3 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-[16px] text-[#0F172A]">Scan OUT</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleCamera}
                  className="h-9 px-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-[#1E3A8A] text-[12px] font-semibold flex items-center gap-1.5 active:bg-[#E2E8F0]"
                >
                  <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                  <span>{isCameraActive ? 'Tutup' : 'Kamera'}</span>
                </button>
                <span className="px-2.5 py-1 rounded-full bg-[#DBEAFE] text-[#1E3A8A] text-[11px] font-semibold">
                  Batch Mode
                </span>
              </div>
            </div>

            <form onSubmit={handleInputSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <span
                  className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-[#1E3A8A] pointer-events-none"
                  aria-hidden="true"
                >
                  barcode_scanner
                </span>
                <input
                  ref={scanInputRef}
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan ID item..."
                  className="w-full h-11 pl-10 pr-3 py-2 bg-white border-2 border-[#1E3A8A] rounded-lg text-[14px] text-[#0F172A] placeholder:text-[#475569] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 bg-[#1E3A8A] text-white rounded-lg text-[14px] font-semibold active:scale-[0.98] transition-transform shrink-0"
              >
                Scan
              </button>
            </form>
          </div>
        )}
      </header>

      {/* ─── Feedback Pill ─── */}
      {actionFeedback && (
        <div className="mx-4 mt-3 p-3 bg-[#DBEAFE] text-[#1E3A8A] rounded-lg border border-[#1E3A8A]/20 flex items-center gap-2.5 text-[14px] font-semibold animate-fadeIn shadow-sm">
          <span className="material-symbols-outlined text-[18px] text-[#1E3A8A] shrink-0">
            check_circle
          </span>
          <span className="truncate">{actionFeedback}</span>
        </div>
      )}

      {/* ─── Main Content ─── */}
      <main className="flex-1 px-4 py-5 flex flex-col gap-5 max-w-lg w-full mx-auto">
        {/* ============================================================== */}
        {/* PAGE 1: TRANSAKSI (3 TACTILE CARDS - UNIFIED PRIMARY BLUE)    */}
        {/* ============================================================== */}
        {activeTab === 1 && (
          <div className="flex flex-col gap-5 animate-fadeIn">
            {/* Operator Identity Strip */}
            <section
              aria-label="Operator"
              className="bg-white border border-[#CBD5E1] rounded-xl p-4 flex items-center justify-between gap-3 shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#DBEAFE] text-[#1E3A8A] flex items-center justify-center font-bold text-[16px] shrink-0">
                  {initials}
                </div>
                <h2 className="font-bold text-[18px] text-[#0F172A] truncate">
                  {user?.name || 'Dani'}
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#D1FAE5] text-[#065F46] text-[11px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
                <span>Shift Pagi</span>
              </span>
            </section>

            {/* 3 Clean Tactile Transaction Cards */}
            <section aria-label="Transaksi" className="flex flex-col gap-3.5">
              {/* 1. IN — Barang Masuk */}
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
                    1. IN — Barang Masuk
                  </span>
                </div>
                <span className="material-symbols-outlined text-[22px] text-[#1E3A8A] shrink-0">
                  chevron_right
                </span>
              </button>

              {/* 2. MOVE — Relokasi */}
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
                    2. MOVE — Relokasi
                  </span>
                </div>
                <span className="material-symbols-outlined text-[22px] text-[#1E3A8A] shrink-0">
                  chevron_right
                </span>
              </button>

              {/* 3. OUT — Barang Keluar */}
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
                    3. OUT — Barang Keluar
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
        {/* PAGE 2: SCAN OUT (COLLAPSIBLE VIEWFINDER & BATCH QUEUE)        */}
        {/* ============================================================== */}
        {activeTab === 2 && (
          <div className="flex flex-col gap-4 animate-fadeIn">
            {/* Collapsible Camera Viewfinder Card */}
            {isCameraActive && (
              <section
                id="camera-card"
                aria-label="Kamera"
                className="bg-[#0F172A] rounded-xl p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded bg-white/10 text-white text-[11px] font-semibold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#059669] animate-pulse"></span>
                    Live
                  </span>
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className="px-2.5 py-1 rounded bg-white/15 text-white text-[11px] font-semibold"
                  >
                    Tutup
                  </button>
                </div>

                <div
                  id={scannerContainerId}
                  className="w-full max-w-[280px] aspect-square rounded-lg border border-white/20 mx-auto overflow-hidden bg-black"
                ></div>
              </section>
            )}

            {/* Live Scanned Items Queue */}
            <section aria-label="Antrean Scan OUT" className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-bold text-[16px] text-[#0F172A]">
                  Antrean Scan OUT
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#DBEAFE] text-[#1E3A8A] text-[12px] font-semibold tabular-nums">
                  {queue.length} Item
                </span>
              </div>

              <div id="queue-list" className="flex flex-col gap-3">
                {queue.length === 0 ? (
                  <div className="bg-white border border-dashed border-[#CBD5E1] rounded-xl p-8 text-center">
                    <p className="text-[14px] font-semibold text-[#475569]">
                      Antrean kosong
                    </p>
                  </div>
                ) : (
                  queue.map((item, idx) => (
                    <article
                      key={item.uniqueId + idx}
                      className={`${
                        item.isExpired
                          ? 'bg-[#FEE2E2] border-[#DC2626]/40'
                          : 'bg-white border-[#CBD5E1]'
                      } border rounded-xl p-3.5 flex items-start justify-between gap-2.5 shadow-xs`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className={`font-bold text-[15px] ${
                              item.isExpired ? 'text-[#991B1B]' : 'text-[#0F172A]'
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
                          className={`font-mono text-[11px] ${
                            item.isExpired ? 'text-[#991B1B]' : 'text-[#475569]'
                          } mt-1.5 truncate`}
                        >
                          {item.uniqueId}
                        </p>
                      </div>

                      <button
                        type="button"
                        aria-label={`Hapus ${item.name}`}
                        onClick={() => removeItem(idx)}
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          item.isExpired ? 'text-[#991B1B]' : 'text-[#475569]'
                        } hover:bg-[#F8FAFC] shrink-0`}
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 3: PROFIL PENGGUNA & LOGOUT                             */}
        {/* ============================================================== */}
        {activeTab === 3 && (
          <div className="flex flex-col gap-5 animate-fadeIn">
            {/* Profile Identity Card */}
            <section
              aria-label="Identitas"
              className="bg-white border border-[#CBD5E1] rounded-xl p-6 flex flex-col items-center text-center gap-3.5 shadow-xs"
            >
              <div className="w-20 h-20 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center font-bold text-[28px]">
                {initials}
              </div>

              <div className="flex flex-col items-center gap-1">
                <h2 className="font-bold text-[22px] text-[#0F172A]">
                  {user?.name || 'Dani'}
                </h2>
                <span className="px-3 py-0.5 rounded-full bg-[#F8FAFC] border border-[#CBD5E1] font-mono text-[11px] text-[#475569]">
                  {user?.nik || 'MG057'}
                </span>
              </div>

              <div className="px-3.5 py-1.5 rounded-full bg-[#D1FAE5] text-[#065F46] text-[12px] font-semibold flex items-center gap-1.5">
                <span
                  className="material-symbols-outlined text-[16px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  verified_user
                </span>
                <span>Disetujui</span>
              </div>
            </section>

            {/* System Info List */}
            <section
              aria-label="Sistem"
              className="bg-white border border-[#CBD5E1] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden shadow-xs"
            >
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    warehouse
                  </span>
                  <span className="font-semibold text-[14px] text-[#0F172A]">
                    Cikarang Plant
                  </span>
                </div>
                <span className="text-[12px] text-[#475569]">Gudang</span>
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    wifi
                  </span>
                  <span className="font-semibold text-[14px] text-[#0F172A]">
                    Online (24ms)
                  </span>
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-[#059669]"></span>
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[18px] text-[#1E3A8A]">
                    info
                  </span>
                  <span className="font-mono text-[11px] text-[#0F172A]">v0.1.0-prod</span>
                </div>
                <span className="text-[12px] text-[#475569]">Versi</span>
              </div>
            </section>

            {/* Logout Action */}
            <button
              type="button"
              onClick={() => setIsLogoutModalOpen(true)}
              className="w-full h-12 px-4 py-3 bg-[#FEE2E2] text-[#991B1B] border border-[#DC2626]/40 rounded-xl font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
              <span>Keluar Akun</span>
            </button>
          </div>
        )}
      </main>

      {/* ─── Sticky Bottom Submit Dock (Saat Tab 2 Aktif) ─── */}
      {activeTab === 2 && queue.length > 0 && (
        <div className="fixed bottom-14 inset-x-0 bg-white border-t border-[#E2E8F0] px-4 py-3 z-30">
          <button
            type="button"
            onClick={() => setIsSubmitModalOpen(true)}
            className="w-full h-12 px-4 py-3 bg-[#1E3A8A] text-white rounded-xl text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              cloud_upload
            </span>
            <span>SUBMIT ({queue.length})</span>
          </button>
        </div>
      )}

      {/* ─── Bottom Navigation Bar (Stitch Match) ─── */}
      <nav
        aria-label="Navigasi Utama"
        className="fixed bottom-0 inset-x-0 bg-white border-t border-[#E2E8F0] z-30 px-2 py-1.5"
      >
        <div className="grid grid-cols-3 gap-1 max-w-lg mx-auto">
          {/* Tab 1: Transaksi */}
          <button
            type="button"
            onClick={() => setActiveTab(1)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${
              activeTab === 1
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
            <span className="text-[11px] font-semibold">Transaksi</span>
          </button>

          {/* Tab 2: Scan OUT */}
          <button
            type="button"
            onClick={() => setActiveTab(2)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${
              activeTab === 2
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

          {/* Tab 3: Profil */}
          <button
            type="button"
            onClick={() => setActiveTab(3)}
            className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 transition ${
              activeTab === 3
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
            <span className="text-[11px] font-semibold">Profil</span>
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
                Kirim {queue.length} item?
              </h3>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSubmitModalOpen(false)}
                className="h-11 px-4 bg-white border border-[#CBD5E1] text-[#0F172A] rounded-lg text-[14px] font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={confirmSubmitOut}
                className="h-11 px-4 bg-[#1E3A8A] text-white rounded-lg text-[14px] font-semibold disabled:opacity-50"
              >
                {isSubmitting ? 'Mengirim...' : 'Ya, Submit'}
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
              <h3 className="font-bold text-[16px] text-[#0F172A]">Keluar Akun?</h3>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="h-11 px-4 bg-white border border-[#CBD5E1] text-[#0F172A] rounded-lg text-[14px] font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLogoutModalOpen(false)
                  signOut()
                }}
                className="h-11 px-4 bg-[#DC2626] text-white rounded-lg text-[14px] font-semibold"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
