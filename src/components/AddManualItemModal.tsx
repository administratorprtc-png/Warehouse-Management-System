import React, { useEffect, useRef, useState } from 'react'

export interface ManualItemInput {
  itemName: string
  qty: number
  mdDate: string
}

interface Props {
  isOpen: boolean
  onClose: () => void
  onSubmit: (input: ManualItemInput) => Promise<void>
}

export function AddManualItemModal({ isOpen, onClose, onSubmit }: Props) {
  const [itemName, setItemName] = useState('')
  const [mdDate, setMdDate] = useState('')
  const [qty, setQty] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isOpen) return
    setItemName('')
    setMdDate('')
    setQty('1')
    setError(null)
    setIsLoading(false)
    setTimeout(() => nameInputRef.current?.focus(), 120)
  }, [isOpen])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmedName = itemName.trim()
    const parsedQty = Number(qty)

    if (!trimmedName) {
      setError('Part number / nama item wajib diisi')
      nameInputRef.current?.focus()
      return
    }
    if (!mdDate) {
      setError('Tanggal MD wajib diisi')
      return
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 0) {
      setError('Quantity harus berupa bilangan bulat 0 atau lebih')
      return
    }

    setIsLoading(true)
    setError(null)
    try {
      await onSubmit({ itemName: trimmedName, qty: parsedQty, mdDate })
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan item manual')
    } finally {
      setIsLoading(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs">
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-bottom-sheet animate-slide-up"
        role="dialog"
        aria-modal="true"
        aria-label="Tambah Item Manual"
      >
        <div className="mx-auto h-1.5 w-12 rounded-full bg-border-strong mb-4" />

        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="material-symbols-rounded text-primary-600 text-2xl">
              edit_note
            </span>
            <h2 className="text-lg font-bold text-ink">Tambah Item Manual</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="rounded-full p-2 text-ink-secondary hover:bg-surface-muted active:scale-95"
          >
            <span className="material-symbols-rounded text-xl">close</span>
          </button>
        </div>

        <div className="mt-3 rounded-xl bg-primary-50 px-3 py-2 text-[11px] font-medium text-primary-700 border border-primary-100 flex items-start gap-1.5">
          <span className="material-symbols-rounded text-base">info</span>
          <span>
            Item manual tidak memiliki unique ID. Item yang sudah kedaluwarsa akan
            ditandai merah otomatis.
          </span>
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-danger-light px-3 py-2 text-xs text-danger flex items-center gap-1.5">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              Part Number / Nama Item <span className="text-danger">*</span>
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Contoh: JJN62-4B10 1103"
              className="input-field font-mono font-semibold"
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              MD / Tanggal Expired <span className="text-danger">*</span>
            </label>
            <input
              type="date"
              value={mdDate}
              onChange={(e) => setMdDate(e.target.value)}
              className="input-field"
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink uppercase tracking-wider mb-1.5">
              Quantity <span className="text-danger">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="input-field font-mono font-semibold"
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
            <button type="submit" disabled={isLoading} className="btn-primary flex-1">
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
                  Simpan Item
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
