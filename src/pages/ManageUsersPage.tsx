import { useCallback, useEffect, useState } from 'react'
import { adminDeleteUser, adminSetUser, getProfiles, type Profile } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'

export function ManageUsersPage() {
  const { user } = useAuth()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successNotice, setSuccessNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Visible passwords state (toggled per user ID)
  const [visiblePasswords, setVisiblePasswords] = useState<Set<string>>(new Set())

  // User deletion confirmation modal state
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const showSuccess = (msg: string) => {
    setSuccessNotice(msg)
    window.setTimeout(() => setSuccessNotice(null), 4000)
  }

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
      setError(err instanceof Error ? err.message : 'Failed to load user list')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const togglePasswordVisibility = (id: string) => {
    setVisiblePasswords((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const update = async (row: Profile, approved: boolean, role: 'staff' | 'admin') => {
    setBusyId(row.id)
    setError(null)
    try {
      await adminSetUser(row.id, approved, role)
      showSuccess(`${row.name}'s status has been updated.`)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user')
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async () => {
    if (!userToDelete) return
    setIsDeleting(true)
    setError(null)
    try {
      await adminDeleteUser(userToDelete.id)
      showSuccess(`Account ${userToDelete.name} (${userToDelete.nik}) has been deleted.`)
      setUserToDelete(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Manage Users</h2>
          <p className="truncate text-xs text-slate-500 mt-0.5 font-medium">
            Approve new accounts, manage roles, view passwords, and manage the user database
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-6 py-6">
        {error && (
          <div className="mb-4 rounded-xl border border-danger/20 bg-danger-light p-3 text-xs font-semibold text-danger flex items-center gap-2">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{error}</span>
          </div>
        )}

        {successNotice && (
          <div className="mb-4 rounded-xl border border-success/20 bg-success-light p-3 text-xs font-semibold text-success flex items-center gap-2">
            <span className="material-symbols-rounded text-base">check_circle</span>
            <span>{successNotice}</span>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <span className="material-symbols-rounded animate-spin text-4xl text-primary-600">
              progress_activity
            </span>
          </div>
        ) : profiles.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-ink-secondary shadow-card border border-border">
            No registered users yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-white shadow-card border border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">NIK</th>
                    <th className="px-4 py-3 font-semibold">Password</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {profiles.map((row) => {
                    const isSelf = row.id === user?.id
                    const busy = busyId === row.id
                    const isPasswordVisible = visiblePasswords.has(row.id)
                    const hasPassword = Boolean(row.raw_password)

                    return (
                      <tr key={row.id} className={row.approved ? 'hover:bg-slate-50/60' : 'bg-warning-light/40'}>
                        {/* Name */}
                        <td className="px-4 py-3 font-semibold text-ink whitespace-nowrap">
                          {row.name}
                        </td>

                        {/* NIK */}
                        <td className="px-4 py-3 font-mono text-ink-secondary whitespace-nowrap">
                          {row.nik}
                        </td>

                        {/* Password with View Toggle */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          {hasPassword ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 min-w-[70px] inline-block text-center select-all">
                                {isPasswordVisible ? row.raw_password : '••••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() => togglePasswordVisibility(row.id)}
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition"
                                title={isPasswordVisible ? 'Hide password' : 'Show password'}
                              >
                                <span className="material-symbols-rounded text-sm block">
                                  {isPasswordVisible ? 'visibility_off' : 'visibility'}
                                </span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic font-mono" title="Legacy account using shared / default password">
                              (Default)
                            </span>
                          )}
                        </td>

                        {/* Role */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              row.role === 'admin'
                                ? 'bg-primary-50 text-primary-700 border border-primary-200'
                                : 'bg-surface-muted text-ink-secondary border border-slate-200'
                            }`}
                          >
                            {row.role.toUpperCase()}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          {row.approved ? (
                            <span className="font-semibold text-success flex items-center gap-1">
                              <span className="material-symbols-rounded text-sm">check_circle</span>
                              <span>Approved</span>
                            </span>
                          ) : (
                            <span className="rounded-full bg-warning-light px-2 py-0.5 text-[10px] font-bold text-warning border border-warning/30">
                              Pending
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Toggle Approval */}
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() => void update(row, !row.approved, row.role)}
                              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-50 disabled:opacity-40 transition"
                            >
                              {row.approved ? 'Revoke access' : 'Approve'}
                            </button>

                            {/* Toggle Role */}
                            <button
                              type="button"
                              disabled={busy || isSelf}
                              onClick={() =>
                                void update(row, row.approved, row.role === 'admin' ? 'staff' : 'admin')
                              }
                              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-50 disabled:opacity-40 transition"
                            >
                              {row.role === 'admin' ? 'Remove admin' : 'Make admin'}
                            </button>

                            {/* Delete User Button */}
                            {!isSelf ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setUserToDelete(row)}
                                className="rounded-lg border border-danger/30 px-2 py-1 text-[11px] font-semibold text-danger hover:bg-danger-light transition flex items-center gap-1"
                                title="Delete user from database"
                              >
                                <span className="material-symbols-rounded text-xs">delete</span>
                                <span>Delete</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-ink-muted px-2 py-1">Your account</span>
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

      {/* Confirmation Modal: Delete User */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-border rounded-3xl max-w-sm w-full p-6 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-danger-light text-danger flex items-center justify-center shrink-0">
                <span className="material-symbols-rounded text-2xl">warning</span>
              </div>
              <div>
                <h3 className="font-bold text-base text-ink">
                  Delete User?
                </h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  User <strong>{userToDelete.name}</strong> (NIK: <strong>{userToDelete.nik}</strong>) will be permanently deleted from the system and database.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setUserToDelete(null)}
                className="min-h-[36px] px-4 bg-slate-100 text-ink rounded-xl text-xs font-bold hover:bg-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDelete}
                className="min-h-[36px] px-4 bg-danger text-white rounded-xl text-xs font-bold hover:bg-red-700 transition shadow-sm flex items-center gap-1.5"
              >
                {isDeleting && (
                  <span className="material-symbols-rounded text-xs animate-spin">
                    progress_activity
                  </span>
                )}
                <span>{isDeleting ? 'Deleting...' : 'Yes, Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
