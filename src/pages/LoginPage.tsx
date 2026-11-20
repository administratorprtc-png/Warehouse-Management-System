import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_SECONDS = 60

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session, user, signIn } = useAuth()

  const [name, setName] = useState('')
  const [nik, setNik] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [failedCount, setFailedCount] = useState(0)
  const [lockoutRemaining, setLockoutRemaining] = useState(0)

  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || ''

  useEffect(() => {
    if (!session || !user) return
    navigate(fromPath || (user.isAdmin ? '/admin' : '/'), { replace: true })
  }, [session, user, fromPath, navigate])

  useEffect(() => {
    if (lockoutRemaining <= 0) return

    const timer = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          setFailedCount(0)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [lockoutRemaining])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (lockoutRemaining > 0 || isLoading) return

    if (!name.trim() || !nik.trim() || !password) {
      setErrorMessage('Nama, NIK, dan password wajib diisi')
      return
    }

    setIsLoading(true)
    setErrorMessage(null)

    try {
      const profile = await signIn(name, nik, password)
      navigate(fromPath || (profile.isAdmin ? '/admin' : '/'), { replace: true })
    } catch (err) {
      const nextFailed = failedCount + 1
      setFailedCount(nextFailed)

      if (nextFailed >= MAX_FAILED_ATTEMPTS) {
        setLockoutRemaining(LOCKOUT_SECONDS)
        setErrorMessage(
          `Terlalu banyak percobaan gagal. Coba lagi dalam ${LOCKOUT_SECONDS} detik.`
        )
      } else {
        const message = err instanceof Error ? err.message : 'Gagal masuk'
        setErrorMessage(`${message} (${nextFailed}/${MAX_FAILED_ATTEMPTS})`)
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        <PrintecLogo className="w-16 h-16 mb-4" />

        <h1 className="text-xl font-bold text-ink">Masuk Gudang</h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Masukkan nama, NIK, dan password bersama
        </p>

        {lockoutRemaining > 0 && (
          <div className="mt-4 w-full rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger">
            Layar terkunci: coba lagi dalam {lockoutRemaining} detik
          </div>
        )}

        {errorMessage && lockoutRemaining <= 0 && (
          <div className="mt-4 w-full rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger flex items-center justify-center gap-1.5">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 w-full space-y-3 text-left">
          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">Nama</span>
            <input
              type="text"
              className="input-field mt-1"
              placeholder="Nama sesuai data karyawan"
              autoComplete="name"
              autoCapitalize="words"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isLoading || lockoutRemaining > 0}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">NIK (ID)</span>
            <input
              type="text"
              className="input-field mt-1 font-mono"
              placeholder="Contoh: 1234567890123456"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={nik}
              onChange={(e) => setNik(e.target.value)}
              disabled={isLoading || lockoutRemaining > 0}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">Password</span>
            <div className="relative mt-1">
              <input
                type={showPassword ? 'text' : 'password'}
                className="input-field pr-12"
                placeholder="Password bersama"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading || lockoutRemaining > 0}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-rounded text-xl">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={isLoading || lockoutRemaining > 0}
            className="btn-primary mt-2 w-full"
          >
            {isLoading ? (
              <>
                <span className="material-symbols-rounded animate-spin text-lg">
                  progress_activity
                </span>
                Memverifikasi...
              </>
            ) : (
              <>
                <span className="material-symbols-rounded text-lg">login</span>
                Masuk
              </>
            )}
          </button>
        </form>

        <div className="mt-5 text-xs text-ink-secondary">
          Belum punya akun?{' '}
          <Link to="/daftar" className="font-semibold text-primary-600 hover:text-primary-700">
            Daftar
          </Link>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-ink-muted">
          <span className="inline-block h-2 w-2 rounded-full bg-success"></span>
          <span>Printec Locator System</span>
        </div>
      </div>
    </div>
  )
}
