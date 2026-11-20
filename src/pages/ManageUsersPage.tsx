import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminSetUser, getProfiles, type Profile } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'
import { ProfileButton } from '../components/ProfileDrawer'

export function ManageUsersPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const rows = await getProfiles()
      setProfiles(
        [...rows].sort((a, b) => {
          if (a.approved !== b.approved) return a.approved ? 1 : -1
          return a.name.localeCompare(b.name)
        })
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const update = async (row: Profile, approved: boolean, role: 'staff' | 'admin') => {
    setBusyId(row.id)
    setError(null)
    try {
      await adminSetUser(row.id, approved, role)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui pengguna')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="min-h-screen bg-surface-subtle pb-10">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-white px-4 py-3">
        <button
          type="button"
          onClick={() => navigate('/admin')}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink active:scale-95"
          title="Kembali ke Admin"
        >
          <span className="material-symbols-rounded text-xl">arrow_back</span>
        </button>
        <PrintecLogo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-ink">Kelola Pengguna</h1>
          <p className="truncate text-xs text-ink-secondary">
            Setujui akun baru dan atur role
          </p>
        </div>
        <ProfileButton />
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        {error && (
          <div className="mb-4 rounded-xl border border-danger/20 bg-danger-light p-3 text-xs font-semibold text-danger">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <span className="material-symbols-rounded animate-spin text-4xl text-primary-600">
              progress_activity
            </span>
          </div>
        ) : profiles.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-ink-secondary shadow-card">
            Belum ada pengguna terdaftar.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-white shadow-card border border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Nama</th>
                    <th className="px-4 py-3 font-semibold">NIK</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {profiles.map((row) => {
                    const isSelf = row.id === user?.id
                    const busy = busyId === row.id
                    return (
                      <tr key={row.id} className={row.approved ? '' : 'bg-warning-light/40'}>
                        <td className="px-4 py-3 font-semibold text-ink">{row.name}</td>
                        <td className="px-4 py-3 font-mono text-ink-secondary">{row.nik}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                              row.role === 'admin'
                                ? 'bg-primary-50 text-primary-700'
                                : 'bg-surface-muted text-ink-secondary'
                            }`}
                          >
                            {row.role.toUpperCase()}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {row.approved ? (
                            <span className="font-semibold text-success">Disetujui</span>
                          ) : (
                            <span className="rounded-full bg-warning-light px-2 py-1 text-[10px] font-bold text-warning">
                              Menunggu
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => void update(row, !row.approved, row.role)}
                              className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-ink disabled:opacity-40"
                            >
                              {row.approved ? 'Cabut akses' : 'Setujui'}
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() =>
                                void update(row, row.approved, row.role === 'admin' ? 'staff' : 'admin')
                              }
                              className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-ink disabled:opacity-40"
                            >
                              {row.role === 'admin' ? 'Cabut admin' : 'Jadikan admin'}
                            </button>
                            {isSelf && (
                              <span className="self-center text-[10px] text-ink-muted">Akun Anda</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
