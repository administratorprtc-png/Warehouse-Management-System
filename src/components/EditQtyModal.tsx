import React, { useState, useEffect, useRef } from 'react'
import type { Item } from '../lib/api'

interface Props {
  item: Item | null
  isOpen: boolean
  onClose: () => void
  onSave: (item: Item, newQty: number) => Promise<void>
}

export function EditQtyModal({ item, isOpen, onClose, onSave }: Props) {
  const [qty, setQty] = useState<number>(item?.qty ?? 0)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (item && isOpen) {
      setQty(item.qty)
      setError(null)
      setTimeout(() => inputRef.current?.select(), 100)
    }
  }, [item, isOpen])

  if (!isOpen || !item) return null

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isNaN(qty) || qty < 0 || !Number.isInteger(qty)) {
      setError('Qty harus berupa bilangan bulat positif (>= 0)')
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      await onSave(item, qty)
      onClose()
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal mengubah qty')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in">
      <div className="w-full max-w-xs rounded-3xl bg-white p-5 shadow-xl border border-border">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <h3 className="text-sm font-bold text-ink">Ubah Qty Item</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-ink-muted hover:bg-surface-muted"
          >
            <span className="material-symbols-rounded text-lg">close</span>
          </button>
        </div>

        <div className="mt-3">
          <p className="text-xs font-semibold text-ink line-clamp-1">
            {item.item_name}
          </p>
          <p className="font-mono text-[11px] text-ink-muted line-clamp-1">
            {item.unique_id}
          </p>
        </div>

        {error && (
          <p className="mt-2 text-xs font-medium text-danger bg-danger-light p-2 rounded-xl">
            {error}
          </p>
        )}

        <form onSubmit={handleSave} className="mt-4">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setQty((prev) => Math.max(0, prev - 1))}
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-xl font-bold text-ink active:scale-90"
            >
              -
            </button>

            <input
              ref={inputRef}
              type="number"
              min={0}
              step={1}
              value={qty}
              onChange={(e) => setQty(parseInt(e.target.value, 10) || 0)}
              className="h-12 w-24 rounded-2xl border-2 border-primary-500 text-center font-mono text-xl font-bold text-ink focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setQty((prev) => prev + 1)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-xl font-bold text-ink active:scale-90"
            >
              +
            </button>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="btn-secondary flex-1 !py-2.5 !min-h-[44px] text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="btn-primary flex-1 !py-2.5 !min-h-[44px] text-xs"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
