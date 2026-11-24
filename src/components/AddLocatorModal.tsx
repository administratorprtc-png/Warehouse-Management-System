import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { createLocator, getLocatorByCode, type Locator } from '../lib/api'
import { playSuccessBeep, playErrorTone } from '../lib/audio'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (locator: Locator) => void
}

export function AddLocatorModal({ isOpen, onClose, onSuccess }: Props) {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [existingLocator, setExistingLocator] = useState<Locator | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isCameraActive, setIsCameraActive] = useState(false)

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)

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
            const trimmed = decodedText.trim()
            if (trimmed) {
              playSuccessBeep()
              setCode(trimmed)
              stopCamera()
            }
          },
          () => {}
        )
      } catch (err) {
        console.error(err)
        setIsCameraActive(false)
        playErrorTone()
        setError('Kamera tidak dapat diakses')
      }
    }, 80)
  }

  useEffect(() => {
    if (isOpen) {
      setCode('')
      setError(null)
      setExistingLocator(null)
      // Langsung buka kamera saat modal tambah lokator dibuka
      startCamera()
    } else {
      stopCamera()
    }
    return () => {
      stopCamera()
    }
  }, [isOpen])

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmedCode = code.trim()

    if (!trimmedCode) {
      setError('Belum ada hasil scan lokator')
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

      const created = await createLocator(trimmedCode)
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
        <div className="mx-auto h-1.5 w-12 rounded-full bg-[#CBD5E1] mb-4" />

        <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#1E3A8A] text-[24px]">
              photo_camera
            </span>
            <h2 className="text-base font-bold text-[#0F172A]">Scan Lokator Baru</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#475569] hover:bg-[#F8FAFC] active:scale-95"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Existing Locator Warning Banner */}
        {existingLocator && (
          <div className="mt-4 rounded-xl bg-[#FEF3C7] p-4 border border-[#D97706]/30 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-[#92400E] font-semibold text-sm">
              <span className="material-symbols-outlined text-[20px]">warning</span>
              <span>Lokator sudah ada!</span>
            </div>
            <p className="text-xs text-[#0F172A]">
              Lokator <strong>{existingLocator.code}</strong> sudah terdaftar dalam sistem.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate(`/lokator/${existingLocator.id}`)
              }}
              className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white active:scale-95 shadow-sm"
            >
              <span className="material-symbols-outlined text-[16px]">folder_open</span>
              Buka Folder
            </button>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mt-3 rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs text-[#DC2626] flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]">error</span>
            <span>{error}</span>
          </div>
        )}

        {/* Camera container */}
        <div
          className={`mt-4 overflow-hidden rounded-2xl border border-[#CBD5E1] relative bg-black ${
            isCameraActive ? 'block' : 'hidden'
          }`}
        >
          <div id="locator-camera-viewfinder" className="w-full min-h-[220px]" />
          <button
            type="button"
            onClick={stopCamera}
            className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white shadow backdrop-blur-sm z-10"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Hasil Scan Tampil di Sini */}
        {code && !isCameraActive && (
          <div className="mt-4 p-4 rounded-xl bg-[#DBEAFE]/40 border border-[#1E3A8A]/30 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold text-[#1E3A8A] uppercase">
                Hasil Scan
              </span>
              <p className="font-mono text-base font-bold text-[#0F172A] truncate">
                {code}
              </p>
            </div>
            <button
              type="button"
              onClick={startCamera}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-[#1E3A8A] text-xs font-semibold shrink-0 hover:bg-[#F8FAFC]"
            >
              Scan Ulang
            </button>
          </div>
        )}

        {/* Action Buttons: Simpan Lokator atau Batal */}
        <div className="pt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="flex-1 h-12 rounded-xl border border-[#CBD5E1] bg-white text-[#475569] font-semibold text-sm hover:bg-[#F8FAFC] active:scale-[0.98] transition-transform"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={isLoading || !code.trim()}
            className="flex-1 h-12 rounded-xl bg-[#1E3A8A] text-white font-semibold text-sm disabled:opacity-50 active:scale-[0.98] transition-transform flex items-center justify-center gap-2 shadow-sm"
          >
            {isLoading ? (
              <>
                <span className="material-symbols-outlined animate-spin text-[18px]">
                  progress_activity
                </span>
                Menyimpan...
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">check</span>
                Simpan Lokator
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
