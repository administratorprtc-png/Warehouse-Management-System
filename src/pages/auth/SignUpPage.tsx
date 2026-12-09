import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { PrintecLogo } from '../../components/PrintecLogo'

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
      setErrorMessage('Please fill in all fields')
      return
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('Password confirmation does not match')
      return
    }

    setIsLoading(true)
    setErrorMessage(null)
    setNotice(null)

    try {
      const result = await signUp(name, nik, password)
      if (result.needsConfirmation) {
        setNotice('Registration successful. Wait for admin approval before signing in.')
        return
      }
      navigate('/', { replace: true })
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-4 select-none">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 border border-[#E2E8F0] shadow-sm flex flex-col items-center">
        <PrintecLogo className="w-14 h-14 mb-5" />

        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">Create Account</h1>

        {errorMessage && (
          <div className="mt-4 w-full rounded-xl bg-[#FEE2E2] p-3 text-xs font-semibold text-[#DC2626] flex items-center justify-center gap-1.5">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{errorMessage}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 w-full rounded-xl bg-[#D1FAE5] p-3 text-xs font-semibold text-[#065F46] flex items-center justify-center gap-1.5">
            <span className="material-symbols-outlined text-base">check_circle</span>
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 w-full space-y-4 text-left">
          <div>
            <label className="text-xs font-semibold text-[#475569] block mb-1">Name</label>
            <input
              type="text"
              className="w-full h-11 px-3.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
              placeholder="Name"
              autoComplete="name"
              autoCapitalize="words"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[#475569] block mb-1">NIK</label>
            <input
              type="text"
              className="w-full h-11 px-3.5 bg-white border border-[#CBD5E1] rounded-xl font-mono text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
              placeholder="NIK"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={nik}
              onChange={(e) => setNik(e.target.value)}
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[#475569] block mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                className="w-full h-11 pl-3.5 pr-11 bg-white border border-[#CBD5E1] rounded-xl text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A]"
              >
                <span className="material-symbols-outlined text-lg">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#475569] block mb-1">Confirm Password</label>
            <input
              type={showPassword ? 'text' : 'password'}
              className="w-full h-11 px-3.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
              placeholder="Confirm Password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isLoading}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 mt-2 bg-[#1E3A8A] hover:bg-[#1e40af] text-white font-semibold text-sm rounded-xl transition active:scale-[0.98] shadow-sm flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <span className="material-symbols-outlined animate-spin text-lg">progress_activity</span>
            ) : (
              <span>Sign Up</span>
            )}
          </button>
        </form>

        <div className="mt-6 text-xs text-[#64748B]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#1E3A8A] hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  )
}
