import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  getAllItems,
  getAllLocators,
  softDeleteItem,
  softDeleteLocator,
  updateItem,
  updateLocator,
  type Item,
  type Locator,
} from '../lib/api'
import { LinearBarcode } from '../components/LinearBarcode'

type AdminItem = Item & { locators: { code: string } | null }

type EditState =
  | { kind: 'locator'; id: string; code: string; description: string }
  | { kind: 'item'; id: string; item_name: string; qty: string; unique_id: string }

const ADMIN_BARCODE = 'AdminWarehouse123'

export function AdminPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [locators, setLocators] = useState<Locator[]>([])
  const [items, setItems] = useState<AdminItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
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
    const scanState = location.state as { adminScan?: boolean } | null
    if (scanState?.adminScan !== true) {
      navigate('/masuk?admin=1', { replace: true })
      return
    }
    load()
  }, [navigate, location, load])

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

  const handleDeleteLocator = async (locator: Locator) => {
    if (!window.confirm(`Hapus lokator ${locator.code}?`)) return
    try {
      await softDeleteLocator(locator.id)
      setLocators((prev) => prev.filter((l) => l.id !== locator.id))
      notify(`Lokator ${locator.code} dihapus`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal menghapus lokator')
    }
  }

  const handleDeleteItem = async (item: AdminItem) => {
    if (!window.confirm(`Hapus item ${item.unique_id}?`)) return
    try {
      await softDeleteItem(item.id)
      setItems((prev) => prev.filter((i) => i.id !== item.id))
      notify(`Item ${item.unique_id} dihapus`)
    } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      setError(err?.message || 'Gagal menghapus item')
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
        <div>
          <h1 className="text-base font-bold text-ink">Admin Database</h1>
          <p className="text-xs text-ink-secondary">Edit dan hapus data lokator & item</p>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 pt-4">
        <div className="card mb-4 border border-border p-4 text-center">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Barcode Admin
          </span>
          <div className="mt-2 flex justify-center overflow-hidden rounded-xl bg-white p-2">
            <LinearBarcode value={ADMIN_BARCODE} />
          </div>
          <p className="mt-2 font-mono text-xs font-bold text-ink">{ADMIN_BARCODE}</p>
        </div>

        {notice && (
          <div className="mb-3 rounded-xl bg-success-light p-3 text-xs font-semibold text-success">
            {notice}
          </div>
        )}
        {error && (
          <div className="mb-3 rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-10">
            <span className="material-symbols-rounded animate-spin text-3xl text-primary-600">
              progress_activity
            </span>
          </div>
        ) : (
          <>
            <section className="mb-5">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-secondary">
                Lokator ({locators.length})
              </h2>
              <div className="space-y-2">
                {locators.map((locator) => (
                  <div
                    key={locator.id}
                    className="card flex items-center gap-3 border border-border p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm font-bold text-ink">{locator.code}</p>
                      <p className="truncate text-[11px] text-ink-secondary">
                        {locator.description || 'Tanpa deskripsi'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditState({
                          kind: 'locator',
                          id: locator.id,
                          code: locator.code,
                          description: locator.description ?? '',
                        })
                      }
                      className="rounded-xl border border-border p-2 text-primary-600 active:scale-95"
                      title="Edit lokator"
                    >
                      <span className="material-symbols-rounded text-lg">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLocator(locator)}
                      className="rounded-xl p-2 text-ink-muted hover:text-danger active:scale-95"
                      title="Hapus lokator"
                    >
                      <span className="material-symbols-rounded text-lg">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-secondary">
                Item ({items.length})
              </h2>
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="card flex items-center gap-3 border border-border p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{item.item_name}</p>
                      <p className="truncate font-mono text-[11px] text-ink-secondary">
                        {item.locators?.code ?? '-'} · {item.qty} · {item.unique_id}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditState({
                          kind: 'item',
                          id: item.id,
                          item_name: item.item_name,
                          qty: String(item.qty),
                          unique_id: item.unique_id,
                        })
                      }
                      className="rounded-xl border border-border p-2 text-primary-600 active:scale-95"
                      title="Edit item"
                    >
                      <span className="material-symbols-rounded text-lg">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      className="rounded-xl p-2 text-ink-muted hover:text-danger active:scale-95"
                      title="Hapus item"
                    >
                      <span className="material-symbols-rounded text-lg">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>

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
