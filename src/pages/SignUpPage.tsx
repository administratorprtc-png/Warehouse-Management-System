import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { PrintecLogo } from '../components/PrintecLogo'

export function SignUpPage() {
  const navigate = useNavigate()
  const { signUp } = useAuth()

  const [name, setName] = useState('')
  const [nik, setNik] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isLoading) return

    if (!name.trim() || !nik.trim() || !password) {
      setErrorMessage('Nama, NIK, dan password wajib diisi')
      return
    }
    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi password tidak sama')
      return
    }

    setIsLoading(true)
    setErrorMessage(null)
    setNotice(null)

    try {
      const result = await signUp(name, nik, password)
      if (result.needsConfirmation) {
        setNotice('Akun berhasil dibuat. Silakan cek email untuk konfirmasi, lalu masuk.')
        return
      }
      navigate('/', { replace: true })
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat akun')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-4 select-none">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-card border border-border flex flex-col items-center text-center">
        <PrintecLogo className="w-16 h-16 mb-4" />

        <h1 className="text-xl font-bold text-ink">Daftar Akun Gudang</h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Buat akun sendiri dengan NIK dan password Anda
        </p>

        {errorMessage && (
          <div className="mt-4 w-full rounded-xl bg-danger-light p-3 text-xs font-semibold text-danger flex items-center justify-center gap-1.5">
            <span className="material-symbols-rounded text-base">error</span>
            <span>{errorMessage}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 w-full rounded-xl bg-success-light p-3 text-xs font-semibold text-success flex items-center justify-center gap-1.5">
            <span className="material-symbols-rounded text-base">check_circle</span>
            <span>{notice}</span>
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
              disabled={isLoading}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">NIK (ID)</span>
            <input
              type="text"
              className="input-field mt-1 font-mono"
              placeholder="Contoh: MG057"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={nik}
              onChange={(e) => setNik(e.target.value)}
              disabled={isLoading}
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">Password</span>
            <div className="relative mt-1">
              <input
                type={showPassword ? 'text' : 'password'}
                className="input-field pr-12"
                placeholder="Minimal 6 karakter"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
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

          <label className="block">
            <span className="text-xs font-semibold text-ink-secondary">
              Konfirmasi Password
            </span>
            <input
              type={showPassword ? 'text' : 'password'}
              className="input-field mt-1"
              placeholder="Ulangi password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isLoading}
            />
          </label>

          <button type="submit" disabled={isLoading} className="btn-primary mt-2 w-full">
            {isLoading ? (
              <>
                <span className="material-symbols-rounded animate-spin text-lg">
                  progress_activity
                </span>
                Membuat akun...
              </>
            ) : (
              <>
                <span className="material-symbols-rounded text-lg">person_add</span>
                Daftar
              </>
            )}
          </button>
        </form>

        <div className="mt-5 text-xs text-ink-secondary">
          Sudah punya akun?{' '}
          <Link to="/masuk" className="font-semibold text-primary-600 hover:text-primary-700">
            Masuk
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
