import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { createLocator, getLocatorByCode, type Locator } from '../lib/api'
import { normaliseLocatorCode } from '../lib/parser'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (locator: Locator) => void
}

export function AddLocatorModal({ isOpen, onClose, onSuccess }: Props) {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [warning, setWarning] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [existingLocator, setExistingLocator] = useState<Locator | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isCameraActive, setIsCameraActive] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

  useEffect(() => {
    if (isOpen) {
      setCode('')
      setDescription('')
      setWarning(null)
      setError(null)
      setExistingLocator(null)
      setIsCameraActive(false)
      setTimeout(() => inputRef.current?.focus(), 150)
    } else {
      stopCamera()
    }
  }, [isOpen])

  const stopCamera = async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop()
        }
        html5QrCodeRef.current.clear()
      } catch (err) {
        console.error('Camera stop error:', err)
      } finally {
        html5QrCodeRef.current = null
        setIsCameraActive(false)
      }
    }
  }

  const startCamera = async () => {
    setError(null)
    setIsCameraActive(true)

    setTimeout(async () => {
      try {
        if (html5QrCodeRef.current) {
          try {
            if (html5QrCodeRef.current.isScanning) {
              await html5QrCodeRef.current.stop()
            }
            html5QrCodeRef.current.clear()
          } catch {}
          html5QrCodeRef.current = null
        }

        const qrScanner = new Html5Qrcode('locator-camera-viewfinder')
        html5QrCodeRef.current = qrScanner

        await qrScanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const { code: normalized } = normaliseLocatorCode(decodedText)
            setCode(normalized)
            stopCamera()
            inputRef.current?.focus()
          },
          () => {}
        )
      } catch (err) {
        console.error(err)
        setIsCameraActive(false)
        setError('Kamera tidak dapat diakses')
      }
    }, 50)
  }

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    setCode(raw)
    setExistingLocator(null)
    setError(null)

    if (raw.trim()) {
      const { warning: warn } = normaliseLocatorCode(raw)
      setWarning(warn ?? null)
    } else {
      setWarning(null)
    }
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmedCode = code.toUpperCase().trim()

    if (!trimmedCode) {
      setError('Kode lokator wajib diisi')
      inputRef.current?.focus()
      return
    }

    setIsLoading(true)
    setError(null)
    setExistingLocator(null)

    try {
      // First check if it already exists
      const existing = await getLocatorByCode(trimmedCode)
      if (existing) {
        setExistingLocator(existing)
        setIsLoading(false)
        return
      }

      const created = await createLocator(trimmedCode, description.trim() || undefined)
      if (onSuccess) onSuccess(created)
      onClose()
      navigate(`/lokator/${created.id}`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (err?.code === '23505') {
        const found = await getLocatorByCode(trimmedCode)
        if (found) {
          setExistingLocator(found)
        } else {
          setError('Lokator dengan kode ini sudah ada')
        }
      } else {
        setError(err?.message || 'Gagal menambahkan lokator')
      }
    } finally {
      setIsLoading(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs transition-opacity">
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-bottom-sheet animate-slide-up"
        role="dialog"
        aria-modal="true"
      >
        {/* Drag pill handle */}
        <div className="mx-auto h-1.5 w-12 rounded-full bg-border-strong mb-4" />

        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="material-symbols-rounded text-primary-600 text-2xl">
              create_new_folder
            </span>
            <h2 className="text-lg font-bold text-ink">Tambah Lokator Baru</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-ink-secondary hover:bg-surface-muted active:scale-95"
          >
            <span className="material-symbols-rounded text-xl">close</span>
          </button>
        </div>

        {/* Existing Locator Warning Banner */}
        {existingLocator && (
          <div className="mt-4 rounded-2xl bg-warning-light p-4 border border-warning/30 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-warning font-semibold text-sm">
              <span className="material-symbols-rounded text-xl">warning</span>
              <span>Lokator sudah ada!</span>
            </div>
            <p className="text-xs text-ink">
              Lokator <strong>{existingLocator.code}</strong> sudah terdaftar dalam sistem.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate(`/lokator/${existingLocator.id}`)
              }}
              className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-xs font-semibold text-white active:scale-95 shadow-sm"
            >
              <span className="material-symbols-rounded text-base">folder_open</span>
              Buka Folder
            </button>
          </div>
        )}

        {/* Format warning */}
        {warning && !existingLocator && (
          <div className="mt-3 rounded-xl bg-warning-light px-3 py-2 text-xs text-warning flex items-center gap-1.5">
            <span className="material-symbols-rounded text-base">info</span>
            <span>{warning}</span>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mt-3 rounded-xl bg-danger-light px-3 py-2 text-xs text-danger flex items-center gap-1.5">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{error}</span>
          </div>
        )}

        {/* Camera container */}
        <div
          className={`mt-4 overflow-hidden rounded-2xl border border-border relative bg-black ${
            isCameraActive ? 'block' : 'hidden'
          }`}
        >
          <div id="locator-camera-viewfinder" className="w-full min-h-[200px]" />
          <button
            type="button"
            onClick={stopCamera}
            className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white shadow backdrop-blur-sm z-10"
          >
            <span className="material-symbols-rounded text-base">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              Kode Lokator <span className="text-danger">*</span>
            </label>
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                type="text"
                value={code}
                onChange={handleCodeChange}
                placeholder="Contoh: LOK-D1-L1"
                className="input-field font-mono font-bold tracking-wide uppercase pr-12"
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={isCameraActive ? stopCamera : startCamera}
                title="Scan kamera"
                className="absolute right-2 rounded-lg p-2 text-ink-secondary hover:text-primary-600 active:scale-95"
              >
                <span className="material-symbols-rounded text-2xl">
                  photo_camera
                </span>
              </button>
            </div>
            <p className="mt-1 text-[11px] text-ink-muted">
              Tekan Enter pada hardware scanner atau ketik manual.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              Deskripsi (Opsional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Rak D1 Lantai 1 Gudang Barat"
              className="input-field"
              disabled={isLoading}
            />
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="btn-secondary flex-1"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLoading || !code.trim()}
              className="btn-primary flex-1"
            >
              {isLoading ? (
                <>
                  <span className="material-symbols-rounded animate-spin text-base">
                    progress_activity
                  </span>
                  Menyimpan...
                </>
              ) : (
                <>
                  <span className="material-symbols-rounded text-base">check</span>
                  Simpan Lokator
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
