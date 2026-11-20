import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getAllItems,
  getAllLocators,
  updateItem,
  updateLocator,
  type Item,
  type Locator,
} from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

type AdminItem = Item & { locators: { code: string } | null }

type EditState =
  | { kind: 'locator'; id: string; code: string; description: string }
  | { kind: 'item'; id: string; item_name: string; qty: string; unique_id: string }

export function AdminPage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const [, setLocators] = useState<Locator[]>([])
  const [, setItems] = useState<AdminItem[]>([])
  const [, setIsLoading] = useState(true)
  const [, setError] = useState<string | null>(null)
  const [, setNotice] = useState<string | null>(null)
  const [editState, setEditState] = useState<EditState | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    try {
      const [locatorList, itemList] = await Promise.all([
        getAllLocators(),
        getAllItems(),
      ])
      setLocators(locatorList)
      setItems(itemList)
      setError(null)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal memuat data')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const notify = (message: string) => {
    setNotice(message)
    setTimeout(() => setNotice(null), 3000)
  }

  const handleSave = async () => {
    if (!editState) return
    try {
      if (editState.kind === 'locator') {
        const updated = await updateLocator(
          editState.id,
          editState.code,
          editState.description
        )
        setLocators((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
      } else {
        const qty = Number(editState.qty)
        if (!Number.isInteger(qty) || qty < 0) {
          setError('Qty harus bilangan bulat dan tidak negatif')
          return
        }
        const updated = await updateItem(editState.id, {
          item_name: editState.item_name,
          qty,
          unique_id: editState.unique_id,
        })
        setItems((prev) =>
          prev.map((i) => (i.id === updated.id ? { ...i, ...updated } : i))
        )
      }
      setEditState(null)
      setError(null)
      notify('Perubahan tersimpan')
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal menyimpan perubahan')
    }
  }

  return (
    <div className="min-h-screen bg-surface-subtle pb-10">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-white px-4 py-3">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink active:scale-95"
          title="Kembali ke Beranda"
        >
          <span className="material-symbols-rounded text-xl">arrow_back</span>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-ink">Admin Database</h1>
          <p className="truncate text-xs text-ink-secondary">
            {user?.name} · {user?.nik}
          </p>
        </div>
        <button
          type="button"
          onClick={() => signOut()}
          title="Keluar"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink-secondary hover:text-danger active:scale-95"
        >
          <span className="material-symbols-rounded text-xl">logout</span>
        </button>
      </header>

      {editState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              Edit {editState.kind === 'locator' ? 'Lokator' : 'Item'}
            </h3>

            {editState.kind === 'locator' ? (
              <div className="mt-4 space-y-3">
                <label className="block">
                  <span className="text-xs font-semibold text-ink-secondary">Kode</span>
                  <input
                    className="input-field mt-1 font-mono"
                    value={editState.code}
                    onChange={(e) =>
                      setEditState((prev) =>
                        prev?.kind === 'locator' ? { ...prev, code: e.target.value } : prev
                      )
                    }
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-ink-secondary">Deskripsi</span>
                  <input
                    className="input-field mt-1"
                    value={editState.description}
                    onChange={(e) =>
                      setEditState((prev) =>
                        prev?.kind === 'locator'
                          ? { ...prev, description: e.target.value }
                          : prev
                      )
                    }
                  />
                </label>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <label className="block">
                  <span className="text-xs font-semibold text-ink-secondary">Nama Item</span>
                  <input
                    className="input-field mt-1"
                    value={editState.item_name}
                    onChange={(e) =>
                      setEditState((prev) =>
                        prev?.kind === 'item' ? { ...prev, item_name: e.target.value } : prev
                      )
                    }
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-ink-secondary">Qty</span>
                  <input
                    type="number"
                    min="0"
                    className="input-field mt-1"
                    value={editState.qty}
                    onChange={(e) =>
                      setEditState((prev) =>
                        prev?.kind === 'item' ? { ...prev, qty: e.target.value } : prev
                      )
                    }
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-ink-secondary">Unique ID</span>
                  <input
                    className="input-field mt-1 font-mono"
                    value={editState.unique_id}
                    onChange={(e) =>
                      setEditState((prev) =>
                        prev?.kind === 'item' ? { ...prev, unique_id: e.target.value } : prev
                      )
                    }
                  />
                </label>
              </div>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setEditState(null)}
                className="btn-secondary flex-1"
              >
                Batal
              </button>
              <button type="button" onClick={handleSave} className="btn-primary flex-1">
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
