import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { useAuth } from '../contexts/AuthContext'
import { findItemByUniqueId, dispatchItem, Item } from '../lib/api'
import { parseScan } from '../lib/parser'
import { getMdDate, isExpired, formatMdDate, EXPIRED_LABEL } from '../lib/md'
import { playSuccessBeep, playErrorTone, playDuplicateBuzz } from '../lib/audio'
import { PrintecLogo } from '../components/PrintecLogo'

interface ScannedOutItem {
  id: string
  itemName: string
  qty: number
  uniqueId: string
  locatorCode: string
  mdDate: string | null
  isExpired: boolean
  originalItem: Item
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const today = new Date()

  // Tab / Page State: 1 = Transactions, 2 = OUT Camera & Batch, 3 = Profile
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1)

  // ─── STATE PAGE 2 (OUT SCANNER & BATCH SUBMIT) ─────────────
  const [scannedList, setScannedList] = useState<ScannedOutItem[]>([])
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [manualInput, setManualInput] = useState('')
  const [alertPopup, setAlertPopup] = useState<{
    type: 'success' | 'warning' | 'error'
    title: string
    message: string
  } | null>(null)
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)
  const scannerContainerId = 'outbound-camera-view'
  const textInputRef = useRef<HTMLInputElement>(null)

  // Auto focus input on tab 2
  useEffect(() => {
    if (activeTab === 2) {
      textInputRef.current?.focus()
    }
  }, [activeTab])

  // Stop camera when leaving tab 2
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        html5QrCodeRef.current.stop().catch(() => {})
      }
    }
  }, [])

  // Process Scanned Code (camera or hardware scanner)
  const handleProcessScan = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim()
      if (!trimmed) return

      // Coba parse format {item_name}.{qty}.{unique_id} atau unique_id langsung
      const parsed = parseScan(trimmed)
      const targetUniqueId = parsed.ok ? parsed.value.unique_id : trimmed

      // 1. Cek Duplikat di batch yang sedang aktif
      const isAlreadyInList = scannedList.some(
        (item) => item.uniqueId.toUpperCase() === targetUniqueId.toUpperCase()
      )
      if (isAlreadyInList) {
        playDuplicateBuzz()
        setAlertPopup({
          type: 'warning',
          title: 'Item Sudah Discan!',
          message: `Item dengan ID ${targetUniqueId} sudah ada di daftar antrean keluar saat ini.`,
        })
        return
      }

      // 2. Cari di database
      try {
        const itemRecord = await findItemByUniqueId(targetUniqueId)
        if (!itemRecord) {
          playErrorTone()
          setAlertPopup({
            type: 'error',
            title: 'Item Tidak Ditemukan',
            message: `Barcode / Unique ID "${targetUniqueId}" tidak ditemukan di database atau stok sudah 0.`,
          })
          return
        }

        const expired = isExpired(itemRecord, today)
        const itemMd = getMdDate(itemRecord, today)

        const newItem: ScannedOutItem = {
          id: itemRecord.id,
          itemName: itemRecord.item_name,
          qty: itemRecord.qty,
          uniqueId: itemRecord.unique_id || targetUniqueId,
          locatorCode: itemRecord.locators?.code || 'Gudang',
          mdDate: formatMdDate(itemMd),
          isExpired: expired,
          originalItem: itemRecord,
        }

        // Mainkan audio scan berhasil
        playSuccessBeep()

        // Tambah ke daftar
        setScannedList((prev) => [newItem, ...prev])

        // Pop up alert saat masukin item
        if (expired) {
          playDuplicateBuzz()
          setAlertPopup({
            type: 'warning',
            title: 'Perhatian: Item Expired!',
            message: `Item ${itemRecord.item_name} sudah melewati tanggal kadaluarsa (MD: ${formatMdDate(itemMd)}). Masuk ke antrean keluar dengan status WARNING.`,
          })
        } else {
          setAlertPopup({
            type: 'success',
            title: 'Item Berhasil Ditambahkan',
            message: `${itemRecord.item_name} (Qty: ${itemRecord.qty}) dari rak ${itemRecord.locators?.code || '—'} berhasil dimasukkan ke daftar.`,
          })
        }
      } catch (err: any) {
        playErrorTone()
        setAlertPopup({
          type: 'error',
          title: 'Kesalahan Sistem',
          message: err.message || 'Gagal memeriksa item di database.',
        })
      }
    },
    [scannedList, today]
  )

  // Start Camera
  const startCamera = async () => {
    setCameraError(null)
    setIsCameraActive(true)
    try {
      const qrCode = new Html5Qrcode(scannerContainerId)
      html5QrCodeRef.current = qrCode
      await qrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          handleProcessScan(decodedText)
        },
        () => {}
      )
    } catch (err: any) {
      setCameraError(err?.message || 'Tidak dapat mengakses kamera belakang.')
      setIsCameraActive(false)
    }
  }

  // Stop Camera
  const stopCamera = async () => {
    if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
      try {
        await html5QrCodeRef.current.stop()
      } catch {}
    }
    setIsCameraActive(false)
  }

  // Submit Semua Item Keluar ke Database
  const handleBatchSubmit = async () => {
    if (scannedList.length === 0) return
    setIsSubmitting(true)
    setShowConfirmSubmit(false)

    try {
      for (const item of scannedList) {
        await dispatchItem({
          itemId: item.id,
          qty: item.qty,
          note: item.isExpired ? 'Keluar dengan status Expired Warning' : 'Keluar normal',
        })
      }

      playSuccessBeep()
      setScannedList([])
      setAlertPopup({
        type: 'success',
        title: 'Pengeluaran Berhasil Disimpan!',
        message: `Total ${scannedList.length} item telah resmi dikeluarkan dari database gudang.`,
      })
    } catch (err: any) {
      playErrorTone()
      setAlertPopup({
        type: 'error',
        title: 'Gagal Menyimpan ke Database',
        message: err.message || 'Terjadi kesalahan saat mengupdate data pengeluaran.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleManualScanSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualInput.trim()) return
    handleProcessScan(manualInput)
    setManualInput('')
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-800">
      {/* ─── HEADER ─── */}
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-3">
          <PrintecLogo className="w-8 h-8" />
          <div>
            <h1 className="font-bold text-base text-slate-900 leading-tight">
              Warehouse System
            </h1>
            <p className="text-xs text-slate-500">
              {activeTab === 1 && 'Pilih Menu Transaksi'}
              {activeTab === 2 && 'Scan Barang Keluar (OUT)'}
              {activeTab === 3 && 'Profil Pengguna'}
            </p>
          </div>
        </div>

        {/* Indikator NIK User */}
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-mono font-bold text-slate-700">
            {user?.nik || 'STAFF'}
          </span>
        </div>
      </header>

      {/* ─── POPUP ALERT / NOTIFIKASI DIALOG ─── */}
      {alertPopup && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 animate-scaleUp">
            <div className="flex items-start gap-3 mb-3">
              <span
                className={`material-symbols-rounded text-3xl shrink-0 ${
                  alertPopup.type === 'success'
                    ? 'text-emerald-500'
                    : alertPopup.type === 'warning'
                    ? 'text-amber-500'
                    : 'text-rose-500'
                }`}
              >
                {alertPopup.type === 'success'
                  ? 'check_circle'
                  : alertPopup.type === 'warning'
                  ? 'warning'
                  : 'error'}
              </span>
              <div>
                <h3 className="font-bold text-base text-slate-900">{alertPopup.title}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {alertPopup.message}
                </p>
              </div>
            </div>
            <button
              onClick={() => setAlertPopup(null)}
              className="w-full mt-2 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition"
            >
              OK, Lanjutkan
            </button>
          </div>
        </div>
      )}

      {/* ─── MODAL KONFIRMASI SUBMIT BATCH OUT ─── */}
      {showConfirmSubmit && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-100 animate-scaleUp">
            <h3 className="font-bold text-lg text-slate-900 mb-2 flex items-center gap-2">
              <span className="material-symbols-rounded text-rose-600">output</span>
              Konfirmasi Submit Pengeluaran
            </h3>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Anda akan memproses <strong>{scannedList.length} item</strong> keluar dari
              sistem database. Stok di lokator terkait akan langsung dikurangi.
            </p>

            <div className="max-h-40 overflow-y-auto mb-4 bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex flex-col gap-1.5 text-xs">
              {scannedList.map((item, idx) => (
                <div key={idx} className="flex justify-between items-center py-1 border-b border-slate-200/60 last:border-0">
                  <span className="font-medium text-slate-800 truncate max-w-[200px]">
                    {item.itemName}
                  </span>
                  <span className="font-bold text-rose-600">-{item.qty} pcs</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmSubmit(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50 transition"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBatchSubmit}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                {isSubmitting ? 'Menyimpan...' : 'Ya, Submit Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── KONTEN HALAMAN UTAMA (SESUAI TAB AKTIF) ─── */}
      <main className="flex-1 max-w-lg w-full mx-auto p-4 flex flex-col pb-24">
        {/* ============================================================== */}
        {/* PAGE 1: MENU UTAMA (3 BUTTON: IN, MOVE, OUT)                  */}
        {/* ============================================================== */}
        {activeTab === 1 && (
          <div className="flex flex-col gap-4 my-auto animate-fadeIn">
            <div className="text-center mb-2">
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Pilih Jenis Transaksi
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Tentukan alur kerja operasional gudang hari ini
              </p>
            </div>

            {/* Tombol 1: BARANG MASUK (IN) */}
            <button
              onClick={() => navigate('/locators?mode=in')}
              className="p-5 bg-white hover:bg-blue-50/50 border-2 border-slate-200 hover:border-blue-500 rounded-2xl shadow-sm transition flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-2xl group-hover:bg-blue-600 group-hover:text-white transition">
                  <span className="material-symbols-rounded text-3xl">input</span>
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-blue-600 uppercase tracking-wider block">
                    Transaksi Masuk
                  </span>
                  <h3 className="text-lg font-black text-slate-900">1. IN (Barang Masuk)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih lokator tujuan & scan material masuk ke rak
                  </p>
                </div>
              </div>
              <span className="material-symbols-rounded text-slate-300 group-hover:text-blue-600 text-2xl transition">
                arrow_forward_ios
              </span>
            </button>

            {/* Tombol 2: RELOKASI (MOVE) */}
            <button
              onClick={() => navigate('/locators?mode=move')}
              className="p-5 bg-white hover:bg-amber-50/50 border-2 border-slate-200 hover:border-amber-500 rounded-2xl shadow-sm transition flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-2xl group-hover:bg-amber-600 group-hover:text-white transition">
                  <span className="material-symbols-rounded text-3xl">swap_horiz</span>
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-amber-600 uppercase tracking-wider block">
                    Perpindahan Rak
                  </span>
                  <h3 className="text-lg font-black text-slate-900">2. MOVE (Relokasi)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pindahkan barang dari satu lokator ke lokator lain
                  </p>
                </div>
              </div>
              <span className="material-symbols-rounded text-slate-300 group-hover:text-amber-600 text-2xl transition">
                arrow_forward_ios
              </span>
            </button>

            {/* Tombol 3: BARANG KELUAR (OUT) */}
            <button
              onClick={() => setActiveTab(2)}
              className="p-5 bg-white hover:bg-rose-50/50 border-2 border-slate-200 hover:border-rose-500 rounded-2xl shadow-sm transition flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-2xl group-hover:bg-rose-600 group-hover:text-white transition">
                  <span className="material-symbols-rounded text-3xl">output</span>
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-rose-600 uppercase tracking-wider block">
                    Pengeluaran Material
                  </span>
                  <h3 className="text-lg font-black text-slate-900">3. OUT (Barang Keluar)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scan langsung barcode item tanpa pilih lokator
                  </p>
                </div>
              </div>
              <span className="material-symbols-rounded text-slate-300 group-hover:text-rose-600 text-2xl transition">
                arrow_forward_ios
              </span>
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 2: PROSES OUT (SCANNER KAMERA / WEDGE + BATCH SUBMIT)      */}
        {/* ============================================================== */}
        {activeTab === 2 && (
          <div className="flex flex-col gap-4 animate-fadeIn">
            {/* Viewfinder Kamera Scanner */}
            <div className="bg-slate-900 rounded-2xl p-4 text-white overflow-hidden shadow-md flex flex-col items-center">
              <div className="w-full flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                  Kamera Scanner Item OUT
                </span>
                <button
                  type="button"
                  onClick={isCameraActive ? stopCamera : startCamera}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded-lg text-xs font-semibold transition"
                >
                  {isCameraActive ? 'Matikan Kamera' : 'Buka Kamera'}
                </button>
              </div>

              {/* Tempat Preview Kamera */}
              <div
                id={scannerContainerId}
                className={`w-full max-w-[280px] aspect-square rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center text-xs text-slate-400 text-center p-4 border border-white/10 ${
                  !isCameraActive && 'hidden'
                }`}
              ></div>

              {!isCameraActive && (
                <div className="py-6 flex flex-col items-center gap-2 text-center">
                  <span className="material-symbols-rounded text-4xl text-slate-600">
                    photo_camera
                  </span>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Klik <strong>Buka Kamera</strong> untuk scan QR kamera, atau gunakan
                    scanner hardware Zebra langsung di bawah.
                  </p>
                </div>
              )}

              {cameraError && (
                <p className="text-xs text-rose-400 mt-2">{cameraError}</p>
              )}
            </div>

            {/* Input Barcode Manual / Keyboard Wedge Scanner */}
            <form onSubmit={handleManualScanSubmit} className="relative">
              <input
                ref={textInputRef}
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Scan / ketik Barcode Item di sini..."
                className="w-full pl-11 pr-24 py-3 bg-white rounded-2xl border border-slate-200 shadow-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 text-sm font-medium transition"
              />
              <span className="material-symbols-rounded absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                barcode_scanner
              </span>
              <button
                type="submit"
                className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm transition"
              >
                Scan
              </button>
            </form>

            {/* Daftar Item yang Baru Saja Discan (Sebelum Submit) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">
                    Daftar Antrean Scan OUT
                  </h3>
                  <span className="px-2 py-0.5 text-xs font-bold bg-rose-100 text-rose-700 rounded-full">
                    {scannedList.length} item
                  </span>
                </div>
                {scannedList.length > 0 && (
                  <button
                    onClick={() => setScannedList([])}
                    className="text-xs text-slate-400 hover:text-rose-600 transition"
                  >
                    Kosongkan
                  </button>
                )}
              </div>

              {scannedList.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 flex flex-col items-center gap-1">
                  <span className="material-symbols-rounded text-3xl text-slate-300">
                    checklist
                  </span>
                  <span>Belum ada item yang discan.</span>
                  <span>Arahkan scanner ke barcode item untuk memulai.</span>
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                  {scannedList.map((item, index) => (
                    <div
                      key={item.uniqueId + index}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${
                        item.isExpired
                          ? 'border-rose-200 bg-rose-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {item.itemName}
                          </span>
                          {item.isExpired && (
                            <span className="px-1.5 py-0.5 text-[9px] font-black bg-rose-600 text-white rounded">
                              {EXPIRED_LABEL}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono text-slate-600">{item.uniqueId}</span>
                          <span>•</span>
                          <span>Rak: {item.locatorCode}</span>
                          <span>•</span>
                          <span>MD: {item.mdDate || '—'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-black text-sm text-slate-900">
                          {item.qty} pcs
                        </span>
                        <button
                          onClick={() =>
                            setScannedList((prev) => prev.filter((_, i) => i !== index))
                          }
                          className="text-slate-300 hover:text-rose-600 text-base"
                          title="Hapus dari antrean"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tombol SUBMIT KE DATABASE */}
              {scannedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(true)}
                  className="w-full mt-4 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  <span className="material-symbols-rounded">cloud_upload</span>
                  <span>SUBMIT PENGELUARAN KE DATABASE ({scannedList.length})</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* PAGE 3: PROFIL PENGGUNA & LOG OUT                             */}
        {/* ============================================================== */}
        {activeTab === 3 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col gap-6 my-auto animate-fadeIn">
            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-slate-900 text-white flex items-center justify-center text-2xl font-black mb-3 shadow-inner">
                {user?.name?.slice(0, 2).toUpperCase() || 'ST'}
              </div>
              <h2 className="text-lg font-black text-slate-900">{user?.name}</h2>
              <span className="text-xs font-mono font-bold text-slate-500 mt-0.5">
                NIK: {user?.nik}
              </span>
              <span className="mt-2 px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold uppercase tracking-wider">
                Staff Disetujui
              </span>
            </div>

            <div className="border-t border-slate-100 pt-4 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => signOut()}
                className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm rounded-xl shadow-sm transition flex items-center justify-center gap-2"
              >
                <span className="material-symbols-rounded">logout</span>
                <span>Log Out (Keluar Akun)</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* ─── BOTTOM NAVIGATION (3 PAGE TABS) ─── */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-6 py-2.5 shadow-lg">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-2">
          {/* TAB 1: Transaksi (IN, MOVE, OUT) */}
          <button
            onClick={() => setActiveTab(1)}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-xs font-bold transition ${
              activeTab === 1
                ? 'text-primary-600 bg-primary-50'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="material-symbols-rounded text-xl mb-0.5">apps</span>
            <span>Transaksi</span>
          </button>

          {/* TAB 2: Scan OUT Langsung */}
          <button
            onClick={() => setActiveTab(2)}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-xs font-bold transition ${
              activeTab === 2
                ? 'text-rose-600 bg-rose-50'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="material-symbols-rounded text-xl mb-0.5">output</span>
            <span>Scan OUT</span>
          </button>

          {/* TAB 3: Profil & Log Out */}
          <button
            onClick={() => setActiveTab(3)}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-xs font-bold transition ${
              activeTab === 3
                ? 'text-slate-900 bg-slate-100'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="material-symbols-rounded text-xl mb-0.5">account_circle</span>
            <span>Profil</span>
          </button>
        </div>
      </nav>
    </div>
  )
}
