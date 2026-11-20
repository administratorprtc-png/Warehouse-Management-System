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

interface AuthContextValue {
  session: Session | null
  loading: boolean
  user: AuthUser | null
  signIn: (name: string, nik: string, password: string) => Promise<AuthUser>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  user: null,
  signIn: async () => ({ name: '', nik: '', isAdmin: false }),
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

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ session, loading, user, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
