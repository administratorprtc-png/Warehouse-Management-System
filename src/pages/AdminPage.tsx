import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  adminDeleteLocator,
  getAllLocators,
  getItemsByLocator,
  type Item,
  type Locator,
} from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'
import { ProfileButton } from '../components/ProfileDrawer'

export function AdminPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, signOut } = useAuth()
  const [locators, setLocators] = useState<Locator[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loadingLocators, setLoadingLocators] = useState(true)
  const [loadingItems, setLoadingItems] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const selectedId = searchParams.get('lokator') ?? ''
  const selected = useMemo(
    () => locators.find((locator) => locator.id === selectedId) ?? null,
    [locators, selectedId]
  )

  const notify = useCallback((message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(null), 3000)
  }, [])

  const loadLocators = useCallback(async () => {
    setLoadingLocators(true)
    try {
      const rows = await getAllLocators()
      setLocators(rows)
      setError(null)
      return rows
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar lokator')
      return []
    } finally {
      setLoadingLocators(false)
    }
  }, [])

  useEffect(() => {
    void loadLocators().then((rows) => {
      if (!searchParams.get('lokator') && rows.length > 0) {
        setSearchParams({ lokator: rows[0].id }, { replace: true })
      }
    })
  }, [loadLocators, searchParams, setSearchParams])

  const loadItems = useCallback(async () => {
    if (!selectedId) {
      setItems([])
      return
    }
    setLoadingItems(true)
    try {
      const rows = await getItemsByLocator(selectedId)
      setItems(rows)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat item lokator')
    } finally {
      setLoadingItems(false)
    }
  }, [selectedId])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const selectLocator = (id: string) => {
    setSearchParams({ lokator: id })
    setConfirmDelete(false)
  }

  const handleDeleteLocator = async () => {
    if (!selected) return
    setDeleting(true)
    setError(null)
    try {
      await adminDeleteLocator(selected.id)
      notify(`Lokator ${selected.code} dihapus`)
      setConfirmDelete(false)
      const rows = await loadLocators()
      const next = rows.find((locator) => locator.id !== selected.id)
      if (next) setSearchParams({ lokator: next.id }, { replace: true })
      else setSearchParams({}, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus lokator')
    } finally {
      setDeleting(false)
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
        <PrintecLogo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-ink">Admin Database</h1>
          <p className="truncate text-xs text-ink-secondary">
            {user?.name} · {user?.nik}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/admin/pengguna')}
          className="flex h-10 items-center gap-1 rounded-xl border border-border bg-white px-3 text-xs font-semibold text-ink active:scale-95"
          title="Kelola Pengguna"
        >
          <span className="material-symbols-rounded text-lg">group</span>
          <span className="hidden sm:inline">Pengguna</span>
        </button>
        <ProfileButton />
        <button
          type="button"
          onClick={() => signOut()}
          title="Keluar"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink-secondary hover:text-danger active:scale-95"
        >
          <span className="material-symbols-rounded text-xl">logout</span>
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        {notice && (
          <div className="mb-4 rounded-xl bg-ink p-3 text-xs font-semibold text-white shadow-lg">
            {notice}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-xl border border-danger/20 bg-danger-light p-3 text-xs font-semibold text-danger">
            {error}
          </div>
        )}

        <section className="rounded-2xl bg-white p-4 shadow-card border border-border">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-ink">Pilih Lokator</h2>
              <p className="text-[11px] text-ink-secondary">
                Item yang ditampilkan hanya milik lokator terpilih.
              </p>
            </div>
            {selected && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex h-9 items-center gap-1 rounded-xl border border-danger/30 bg-danger-light px-3 text-[11px] font-bold text-danger"
              >
                <span className="material-symbols-rounded text-base">delete</span>
                Hapus Lokator
              </button>
            )}
          </div>

          {loadingLocators ? (
            <div className="flex justify-center py-8">
              <span className="material-symbols-rounded animate-spin text-4xl text-primary-600">
                progress_activity
              </span>
            </div>
          ) : locators.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-secondary">
              Belum ada lokator aktif.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {locators.map((locator) => {
                const active = locator.id === selectedId
                return (
                  <button
                    key={locator.id}
                    type="button"
                    onClick={() => selectLocator(locator.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? 'border-primary-600 bg-primary-50 text-primary-700'
                        : 'border-border bg-white text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="block font-mono">{locator.code}</span>
                    {locator.description && (
                      <span className="block text-[10px] font-normal text-ink-secondary">
                        {locator.description}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="mt-5 rounded-2xl bg-white shadow-card border border-border overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-sm font-bold text-ink">
              Item {selected ? `· ${selected.code}` : ''}
            </h2>
            <span className="text-[11px] font-semibold text-ink-secondary">
              {items.length} item
            </span>
          </div>

          {!selected ? (
            <p className="px-4 py-12 text-center text-sm text-ink-secondary">
              Pilih lokator terlebih dahulu.
            </p>
          ) : loadingItems ? (
            <div className="flex justify-center py-12">
              <span className="material-symbols-rounded animate-spin text-4xl text-primary-600">
                progress_activity
              </span>
            </div>
          ) : items.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-ink-secondary">
              Lokator ini belum memiliki item.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Nama Item</th>
                    <th className="px-4 py-3 font-semibold">Qty</th>
                    <th className="px-4 py-3 font-semibold">Unique ID</th>
                    <th className="px-4 py-3 font-semibold">Discan Oleh</th>
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-semibold text-ink">{item.item_name}</td>
                      <td className="px-4 py-3 font-mono text-ink">{item.qty}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-ink-secondary">
                        {item.unique_id}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {item.user_name || '-'}
                        {item.user_nik && (
                          <span className="block font-mono text-[10px]">{item.user_nik}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-ink-secondary">
                        {new Date(item.created_at).toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {confirmDelete && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-ink">Hapus lokator?</h3>
            <p className="mt-2 text-xs text-ink-secondary">
              Lokator <strong className="font-mono">{selected.code}</strong> dan semua itemnya
              akan dihapus sementara. Unique ID item dapat dipakai ulang.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn-secondary flex-1"
                disabled={deleting}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteLocator()}
                className="btn-primary flex-1 bg-danger border-danger hover:bg-danger/90"
                disabled={deleting}
              >
                {deleting ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
