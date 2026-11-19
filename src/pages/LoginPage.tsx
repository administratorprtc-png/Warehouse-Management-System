import { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'
import { LinearBarcode } from '../components/LinearBarcode'

const PREFIX = 'PRINTEC-ACCESS:v1:'
const ADMIN_BARCODE = 'AdminWarehouse123'
const ADMIN_INTENT_KEY = 'printec_admin_intent'
const ADMIN_AUTHORIZED_KEY = 'printec_admin_authorized'
const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_SECONDS = 60

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session } = useAuth()

  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [failedCount, setFailedCount] = useState(0)
  const [lockoutRemaining, setLockoutRemaining] = useState<number>(0)
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [adminScanned, setAdminScanned] = useState(false)

  const hardwareInputRef = useRef<HTMLInputElement>(null)
  const lastScanTimeRef = useRef<number>(0)
  const lastScanCodeRef = useRef<string>('')
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

  // Redirect if already logged in; admin authorization is remembered after the first scan
  useEffect(() => {
    if (!session) return
    if (new URLSearchParams(location.search).has('admin')) {
      if (localStorage.getItem(ADMIN_AUTHORIZED_KEY) === '1') {
        navigate('/admin', { replace: true })
      }
      return
    }

    if (localStorage.getItem(ADMIN_INTENT_KEY) === '1') {
      localStorage.removeItem(ADMIN_INTENT_KEY)
      localStorage.setItem(ADMIN_AUTHORIZED_KEY, '1')
      navigate('/admin', { replace: true })
      return
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const from = (location.state as any)?.from?.pathname || '/'
    navigate(from, { replace: true })
  }, [session, navigate, location])

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutRemaining <= 0) return

    const timer = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          setFailedCount(0)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [lockoutRemaining])

  // Maintain focus on hardware scanner input
  useEffect(() => {
    const focusInput = () => {
      if (lockoutRemaining <= 0 && !isLoading) {
        hardwareInputRef.current?.focus()
      }
    }
    focusInput()
    const interval = setInterval(focusInput, 1500)
    return () => clearInterval(interval)
  }, [lockoutRemaining, isLoading])

  // Process access QR code payload
  const handleAccessScan = useCallback(
    async (rawCode: string) => {
      if (lockoutRemaining > 0 || isLoading) return

      const now = Date.now()
      const trimmed = rawCode.trim()

      // Prevent duplicate scan within 1 second
      if (
        trimmed === lastScanCodeRef.current &&
        now - lastScanTimeRef.current < 1000
      ) {
        return
      }
      lastScanTimeRef.current = now
      lastScanCodeRef.current = trimmed

      if (trimmed === ADMIN_BARCODE) {
        setAdminScanned(true)
        setErrorMessage(null)
        localStorage.setItem(ADMIN_INTENT_KEY, '1')
        if (session) {
          localStorage.removeItem(ADMIN_INTENT_KEY)
          localStorage.setItem(ADMIN_AUTHORIZED_KEY, '1')
          navigate('/admin', { replace: true })
        }
        return
      }

      if (!trimmed.startsWith(PREFIX)) {
        setErrorMessage('QR bukan QR akses')
        return
      }

      let secret: string | null = trimmed.slice(PREFIX.length).trim()
      const sharedEmail = import.meta.env.VITE_SHARED_EMAIL as string

      if (!secret || !sharedEmail) {
        setErrorMessage('QR akses tidak valid')
        return
      }

      setIsLoading(true)
      setErrorMessage(null)

      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: sharedEmail,
          password: secret,
        })

        // Wipe secret from memory
        secret = null

        if (error) {
          const nextFailed = failedCount + 1
          setFailedCount(nextFailed)

          if (nextFailed >= MAX_FAILED_ATTEMPTS) {
            setLockoutRemaining(LOCKOUT_SECONDS)
            setErrorMessage(
              `Terlalu banyak percobaan gagal. Layar terkunci selama ${LOCKOUT_SECONDS} detik.`
            )
          } else {
            setErrorMessage(
              `QR akses tidak valid (${nextFailed}/${MAX_FAILED_ATTEMPTS})`
            )
          }
        } else {
          // Success: AuthContext will trigger navigation via session effect
          setFailedCount(0)
        }
      } catch {
        setErrorMessage('Terjadi gangguan jaringan. Coba lagi.')
      } finally {
        setIsLoading(false)
        if (hardwareInputRef.current) {
          hardwareInputRef.current.value = ''
          hardwareInputRef.current.focus()
        }
      }
    },
    [failedCount, lockoutRemaining, isLoading, session, navigate]
  )

  // Start Camera scanner
  const startCamera = async () => {
    setCameraError(null)
    setIsCameraActive(true)

    try {
      const qrCode = new Html5Qrcode('camera-viewfinder')
      html5QrCodeRef.current = qrCode

      await qrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
        },
        (decodedText) => {
          handleAccessScan(decodedText)
        },
        () => {
          // Scan frame tick without QR match - ignore
        }
      )
    } catch (err) {
      console.error(err)
      setIsCameraActive(false)
      setCameraError(
        'Kamera tidak dapat diakses. Pastikan izin kamera aktif dan menggunakan HTTPS.'
      )
    }
  }

  // Stop Camera scanner
  const stopCamera = async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop()
        }
        html5QrCodeRef.current.clear()
      } catch (err) {
        console.error('Error stopping camera:', err)
      } finally {
        html5QrCodeRef.current = null
        setIsCameraActive(false)
      }
    }
  }

  // Clean up camera on unmount
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current) {
        if (html5QrCodeRef.current.isScanning) {
          html5QrCodeRef.current.stop().catch(() => { })
        }
      }
    }
  }, [])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      {/* Hidden input to capture hardware barcode/QR scanner */}
      <input
        ref={hardwareInputRef}
        type="text"
        inputMode="none"
        autoComplete="off"
        className="fixed -top-96 left-0 opacity-0 pointer-events-none"
        aria-hidden="true"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const val = e.currentTarget.value
            e.currentTarget.value = ''
            if (val) {
              handleAccessScan(val)
            }
          }
        }}
      />

      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        {/* App Logo */}
        <PrintecLogo className="w-16 h-16 mb-4" />

        <h1 className="text-xl font-bold text-ink">Masuk Gudang</h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Scan QR akses untuk masuk
        </p>

        {/* Lockout banner */}
        {lockoutRemaining > 0 && (
          <div className="mt-4 w-full rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger">
            Layar terkunci: coba lagi dalam {lockoutRemaining} detik
          </div>
        )}

        {/* Error message banner */}
        {errorMessage && lockoutRemaining <= 0 && (
          <div className="mt-4 w-full rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger flex items-center justify-center gap-1.5">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Admin barcode confirmation */}
        {adminScanned && (
          <div className="mt-4 w-full rounded-xl bg-primary-50 p-3 text-center text-xs font-semibold text-primary-700">
            AdminWarehouse123 — scan QR akses untuk membuka halaman admin.
          </div>
        )}

        {/* Camera Viewfinder / Placeholder Card */}
        <div className="mt-5 w-full overflow-hidden rounded-2xl border-2 border-dashed border-border bg-surface-subtle relative flex flex-col items-center justify-center min-h-[260px]">
          <div
            id="camera-viewfinder"
            className={`w-full ${isCameraActive ? 'block' : 'hidden'}`}
          />

          {!isCameraActive && (
            <div className="p-6 flex flex-col items-center text-center">
              <span className="material-symbols-rounded text-5xl text-ink-muted mb-2 animate-pulse">
                barcode_scanner
              </span>
              <p className="text-[11px] text-ink-muted mt-1">
                Arahkan scanner genggam ke QR akses atau aktifkan kamera
              </p>

              <button
                type="button"
                onClick={startCamera}
                disabled={lockoutRemaining > 0 || isLoading}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-primary-300 bg-primary-50 px-4 py-2.5 text-xs font-semibold text-primary-700 active:scale-95 transition-all"
              >
                <span className="material-symbols-rounded text-base">photo_camera</span>
                Buka Kamera Handphone
              </button>
            </div>
          )}

          {isCameraActive && (
            <button
              type="button"
              onClick={stopCamera}
              className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white shadow backdrop-blur-sm active:scale-90"
            >
              <span className="material-symbols-rounded text-lg">close</span>
            </button>
          )}

          {isLoading && (
            <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex flex-col items-center justify-center z-10">
              <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
                progress_activity
              </span>
              <p className="mt-2 text-xs font-semibold text-ink">
                Memverifikasi QR Akses...
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="mt-2 text-[11px] text-danger">{cameraError}</p>
        )}

        {/* Admin barcode */}
        <div className="mt-6 w-full border-t border-border pt-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Barcode Admin
          </p>
          <div className="mt-2 flex justify-center overflow-hidden rounded-xl bg-white p-2">
            <LinearBarcode value={ADMIN_BARCODE} />
          </div>
          <p className="mt-1 font-mono text-[11px] text-ink-secondary">
            {ADMIN_BARCODE}
          </p>
        </div>

        {/* Footer info */}
        <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-ink-muted">
          <span className="inline-block h-2 w-2 rounded-full bg-success"></span>
          <span>Printec Locator System</span>
        </div>
      </div>
    </div>
  )
}
