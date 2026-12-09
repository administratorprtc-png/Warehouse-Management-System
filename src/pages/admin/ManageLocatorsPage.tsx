import { useCallback, useEffect, useState } from 'react'
import {
  adminDeleteLocator,
  getLocatorSummaries,
  setLocatorCapacity,
  type LocatorSummary,
} from '../../lib/api'

export function ManageLocatorsPage() {
  const [locators, setLocators] = useState<LocatorSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successNotice, setSuccessNotice] = useState<string | null>(null)

  const [editing, setEditing] = useState<LocatorSummary | null>(null)
  const [capacityInput, setCapacityInput] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const [locatorToDelete, setLocatorToDelete] = useState<LocatorSummary | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const showSuccess = (msg: string) => {
    setSuccessNotice(msg)
    window.setTimeout(() => setSuccessNotice(null), 4000)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const rows = await getLocatorSummaries()
      setLocators([...rows].sort((a, b) => a.code.localeCompare(b.code)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load locator list')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openCapacityModal = (locator: LocatorSummary) => {
    setEditing(locator)
    setCapacityInput(String(locator.max_capacity))
    setError(null)
  }

  const saveCapacity = async () => {
    if (!editing) return
    const nextCapacity = Number(capacityInput)
    if (!Number.isInteger(nextCapacity) || nextCapacity <= 0) {
      setError('Capacity must be a positive whole number.')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await setLocatorCapacity(editing.id, nextCapacity)
      showSuccess(`Capacity for ${editing.code} has been updated to ${nextCapacity}.`)
      setEditing(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update capacity')
    } finally {
      setIsSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!locatorToDelete) return
    setIsDeleting(true)
    setError(null)
    try {
      await adminDeleteLocator(locatorToDelete.id)
      showSuccess(`Locator ${locatorToDelete.code} has been deleted.`)
      setLocatorToDelete(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete locator')
    } finally {
      setIsDeleting(false)
    }
  }

  const formatNumber = (value: number) =>
    value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')

  const nextCapacity = Number(capacityInput)
  const capacityBelowUsed =
    editing !== null &&
    Number.isInteger(nextCapacity) &&
    nextCapacity > 0 &&
    nextCapacity < editing.used_capacity

  return (
    <>
      <header className="shrink-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Manage Locator</h2>
          <p className="truncate text-xs text-slate-500 mt-0.5 font-medium">
            Set locator capacity and remove locators that are no longer in use
          </p>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <main className="mx-auto w-full max-w-6xl px-6 py-6">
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
        ) : locators.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-ink-secondary shadow-card border border-border">
            No locators yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-white shadow-card border border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Code</th>
                    <th className="px-4 py-3 font-semibold">Description</th>
                    <th className="px-4 py-3 font-semibold text-right">Used</th>
                    <th className="px-4 py-3 font-semibold text-right">Capacity</th>
                    <th className="px-4 py-3 font-semibold text-right">Available</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {locators.map((row) => {
                    const overCapacity = row.used_capacity > row.max_capacity
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-mono font-semibold text-ink whitespace-nowrap">
                          {row.code}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {row.description || '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap">
                          {formatNumber(row.used_capacity)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap">
                          {formatNumber(row.max_capacity)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                            overCapacity ? 'text-danger' : 'text-success'
                          }`}
                        >
                          {formatNumber(row.available_capacity)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCapacityModal(row)}
                              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-50 disabled:opacity-40 transition"
                            >
                              Set capacity
                            </button>
                            <button
                              type="button"
                              onClick={() => setLocatorToDelete(row)}
                              className="rounded-lg border border-danger/30 px-2 py-1 text-[11px] font-semibold text-danger hover:bg-danger-light transition flex items-center gap-1 disabled:opacity-40"
                            >
                              <span className="material-symbols-rounded text-xs">delete</span>
                              <span>Delete</span>
                            </button>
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

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-border rounded-3xl max-w-sm w-full p-6 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-primary-50 text-primary-700 flex items-center justify-center shrink-0">
                <span className="material-symbols-rounded text-2xl">straighten</span>
              </div>
              <div>
                <h3 className="font-bold text-base text-ink">Set Capacity</h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  Locator <strong>{editing.code}</strong> currently holds{' '}
                  <strong>{formatNumber(editing.used_capacity)}</strong> pcs.
                </p>
              </div>
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
              Maximum capacity
              <input
                type="number"
                min={1}
                step={1}
                value={capacityInput}
                onChange={(e) => setCapacityInput(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl border border-border text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>

            {capacityBelowUsed && (
              <div className="rounded-xl border border-warning/30 bg-warning-light p-3 text-[11px] font-semibold text-warning flex items-start gap-2">
                <span className="material-symbols-rounded text-base">warning</span>
                <span>
                  Capacity is below the current stock. New inbound and move requests will be
                  blocked until usage drops below this value.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setEditing(null)}
                className="min-h-[36px] px-4 bg-slate-100 text-ink rounded-xl text-xs font-bold hover:bg-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={saveCapacity}
                className="min-h-[36px] px-4 bg-primary-600 text-white rounded-xl text-xs font-bold hover:bg-primary-700 transition shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSaving && (
                  <span className="material-symbols-rounded text-xs animate-spin">
                    progress_activity
                  </span>
                )}
                <span>{isSaving ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {locatorToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-border rounded-3xl max-w-sm w-full p-6 shadow-2xl flex flex-col gap-4 animate-slide-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-danger-light text-danger flex items-center justify-center shrink-0">
                <span className="material-symbols-rounded text-2xl">warning</span>
              </div>
              <div>
                <h3 className="font-bold text-base text-ink">Delete Locator?</h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  Locator <strong>{locatorToDelete.code}</strong> will be removed from the active
                  locator list. The locator will only be deleted when it no longer has active items.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setLocatorToDelete(null)}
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

