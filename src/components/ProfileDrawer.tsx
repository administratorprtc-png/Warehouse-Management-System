import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from './PrintecLogo'

interface DrawerContextValue {
  openDrawer: () => void
  closeDrawer: () => void
}

const DrawerContext = createContext<DrawerContextValue>({
  openDrawer: () => {},
  closeDrawer: () => {},
})

export function useProfileDrawer() {
  return useContext(DrawerContext)
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function ProfileDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const openDrawer = useCallback(() => setOpen(true), [])
  const closeDrawer = useCallback(() => setOpen(false), [])

  useEffect(() => {
    setOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrawer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, closeDrawer])

  const go = (path: string) => {
    closeDrawer()
    navigate(path)
  }

  const handleSignOut = async () => {
    closeDrawer()
    await signOut()
    navigate('/masuk', { replace: true })
  }

  return (
    <DrawerContext.Provider value={{ openDrawer, closeDrawer }}>
      {children}

      {open && user && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close profile"
            onClick={closeDrawer}
            className="absolute inset-0 bg-black/40"
          />

          <aside className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-white shadow-2xl animate-slide-in-left">
            <div className="flex items-center gap-3 border-b border-border px-4 py-4">
              <PrintecLogo className="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">User Profile</p>
                <p className="text-[11px] text-ink-secondary">Printec Locator System</p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                title="Close"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-secondary hover:bg-surface-muted"
              >
                <span className="material-symbols-rounded text-xl">close</span>
              </button>
            </div>

            <div className="border-b border-border px-4 py-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-lg font-bold text-primary-700">
                {initialsOf(user.name) || '?'}
              </div>
              <p className="mt-3 truncate text-base font-bold text-ink">{user.name}</p>
              <p className="font-mono text-xs text-ink-secondary">{user.nik}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-primary-50 px-2.5 py-1 text-[10px] font-bold text-primary-700">
                  {user.role.toUpperCase()}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    user.approved
                      ? 'bg-success-light text-success'
                      : 'bg-warning-light text-warning'
                  }`}
                >
                  {user.approved ? 'Approved' : 'Pending'}
                </span>
              </div>
            </div>

            <nav className="flex-1 space-y-1 px-3 py-4">
              <button
                type="button"
                onClick={() => go('/')}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                  location.pathname === '/'
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-ink hover:bg-surface-muted'
                }`}
              >
                <span className="material-symbols-rounded text-xl">home</span>
                Home
              </button>

              {user.isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => go('/admin')}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      location.pathname === '/admin'
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="material-symbols-rounded text-xl">
                      admin_panel_settings
                    </span>
                    Admin Database
                  </button>
                  <button
                    type="button"
                    onClick={() => go('/admin/md')}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      location.pathname === '/admin/md'
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="material-symbols-rounded text-xl">event_busy</span>
                    MD List
                  </button>
                  <button
                    type="button"
                    onClick={() => go('/admin/pengguna')}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      location.pathname === '/admin/pengguna'
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="material-symbols-rounded text-xl">group</span>
                    Manage Users
                  </button>
                  <button
                    type="button"
                    onClick={() => go('/admin/table-data')}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      location.pathname === '/admin/table-data'
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="material-symbols-rounded text-xl">table_view</span>
                    Data Table
                  </button>
                </>
              )}
            </nav>

            <div className="border-t border-border p-3">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-danger hover:bg-danger-light"
              >
                <span className="material-symbols-rounded text-xl">logout</span>
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}
    </DrawerContext.Provider>
  )
}

export function ProfileButton() {
  const { openDrawer } = useProfileDrawer()
  const { user } = useAuth()

  return (
    <button
      type="button"
      onClick={openDrawer}
      title="Profile"
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-200 bg-primary-50 text-xs font-bold text-primary-700 active:scale-95"
    >
      {initialsOf(user?.name ?? '') || (
        <span className="material-symbols-rounded text-xl">person</span>
      )}
    </button>
  )
}
