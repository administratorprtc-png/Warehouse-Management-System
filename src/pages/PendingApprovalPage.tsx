import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'

export function PendingApprovalPage() {
  const { user, refreshProfile, signOut } = useAuth()
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const handleCheck = async () => {
    setChecking(true)
    setMessage(null)
    try {
      const row = await refreshProfile()
      if (!row?.approved) setMessage('Your account has not been approved yet. Please try again later.')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to check account status')
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        <PrintecLogo className="w-16 h-16 mb-4" />

        <div className="inline-flex items-center gap-1.5 rounded-full bg-warning-light px-3 py-1 text-xs font-bold text-warning mb-3">
          <span className="material-symbols-rounded text-base">schedule</span>
          <span>Pending approval</span>
        </div>

        <h1 className="text-xl font-bold text-ink">Waiting for admin approval</h1>
        <p className="mt-2 text-xs text-ink-secondary leading-relaxed">
          Account <span className="font-semibold text-ink">{user?.nik}</span> ({user?.name}) is
          registered, but does not have access yet. Contact your warehouse admin to approve your account.
        </p>

        {message && (
          <div className="mt-4 w-full rounded-xl bg-warning-light p-3 text-xs font-semibold text-warning">
            {message}
          </div>
        )}

        <button
          type="button"
          onClick={handleCheck}
          disabled={checking}
          className="btn-primary mt-6 w-full"
        >
          <span className="material-symbols-rounded text-lg">
            {checking ? 'progress_activity' : 'refresh'}
          </span>
          {checking ? 'Checking...' : 'Check again'}
        </button>

        <button
          type="button"
          onClick={() => void signOut()}
          className="btn-secondary mt-3 w-full"
        >
          <span className="material-symbols-rounded text-lg">logout</span>
          Sign Out
        </button>

        <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-ink-muted">
          <span className="inline-block h-2 w-2 rounded-full bg-warning"></span>
          <span>Printec Locator System</span>
        </div>
      </div>
    </div>
  )
}
