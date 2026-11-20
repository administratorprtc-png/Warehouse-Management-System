import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import {
  authEmailForNik,
  isAdminNik,
  normalizeName,
  normalizeNik,
} from '../lib/auth'
import type { Session } from '@supabase/supabase-js'

export interface AuthUser {
  name: string
  nik: string
  isAdmin: boolean
}

export interface SignUpResult {
  user: AuthUser | null
  needsConfirmation: boolean
}

interface AuthContextValue {
  session: Session | null
  loading: boolean
  user: AuthUser | null
  signIn: (name: string, nik: string, password: string) => Promise<AuthUser>
  signUp: (name: string, nik: string, password: string) => Promise<SignUpResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  user: null,
  signIn: async () => ({ name: '', nik: '', isAdmin: false }),
  signUp: async () => ({ user: null, needsConfirmation: false }),
  signOut: async () => {},
})

function userFromSession(session: Session | null): AuthUser | null {
  if (!session) return null

  const name = String(session.user.user_metadata?.name ?? '').trim()
  const nik = normalizeNik(String(session.user.user_metadata?.nik ?? ''))

  if (!name || !nik) return null

  return { name, nik, isAdmin: isAdminNik(nik) }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setUser(userFromSession(data.session))
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setUser(userFromSession(nextSession))
    })

    return () => subscription.unsubscribe()
  }, [])

  const signIn = useCallback(
    async (name: string, nik: string, password: string): Promise<AuthUser> => {
      const cleanName = name.trim()
      const cleanNik = normalizeNik(nik)

      if (!cleanName || !cleanNik || !password) {
        throw new Error('Nama, NIK, dan password wajib diisi')
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmailForNik(cleanNik),
        password,
      })

      if (error || !data.session) {
        throw new Error('Nama, NIK, atau password salah')
      }

      const metaName = String(data.user.user_metadata?.name ?? '').trim()
      const metaNik = normalizeNik(String(data.user.user_metadata?.nik ?? ''))

      if (
        normalizeName(metaName) !== normalizeName(cleanName) ||
        metaNik !== cleanNik
      ) {
        await supabase.auth.signOut()
        throw new Error('Nama atau NIK tidak sesuai dengan akun')
      }

      const profile: AuthUser = {
        name: metaName,
        nik: metaNik,
        isAdmin: isAdminNik(metaNik),
      }

      setSession(data.session)
      setUser(profile)
      return profile
    },
    []
  )

  const signUp = useCallback(
    async (name: string, nik: string, password: string): Promise<SignUpResult> => {
      const cleanName = name.trim()
      const cleanNik = normalizeNik(nik)

      if (!cleanName || !cleanNik || !password) {
        throw new Error('Nama, NIK, dan password wajib diisi')
      }
      if (!/^[a-z0-9]+$/i.test(cleanNik)) {
        throw new Error('NIK hanya boleh huruf dan angka')
      }

      const { data, error } = await supabase.auth.signUp({
        email: authEmailForNik(cleanNik),
        password,
        options: {
          data: { name: cleanName, nik: cleanNik, role: 'user' },
        },
      })

      if (error) {
        if (error.message.toLowerCase().includes('signups not allowed')) {
          throw new Error('Pendaftaran belum diaktifkan di Supabase. Hubungi admin.')
        }
        throw new Error(error.message)
      }
      if (!data.user) throw new Error('Gagal membuat akun. Silakan coba lagi.')

      if (!data.session) {
        return { user: null, needsConfirmation: true }
      }

      const metaName = String(data.user.user_metadata?.name ?? '').trim()
      const metaNik = normalizeNik(String(data.user.user_metadata?.nik ?? ''))
      const profile: AuthUser = {
        name: metaName || cleanName,
        nik: metaNik || cleanNik,
        isAdmin: isAdminNik(metaNik || cleanNik),
      }

      setSession(data.session)
      setUser(profile)
      return { user: profile, needsConfirmation: false }
    },
    []
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ session, loading, user, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
