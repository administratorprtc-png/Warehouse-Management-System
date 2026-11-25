import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { authEmailForNik, normalizeName, normalizeNik } from '../lib/auth'
import type { Session } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'

type ProfileRow = Database['public']['Tables']['profiles']['Row']

export interface AuthUser {
  id: string
  name: string
  nik: string
  role: 'staff' | 'admin'
  approved: boolean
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
  profile: ProfileRow | null
  refreshProfile: () => Promise<ProfileRow | null>
  signIn: (name: string, nik: string, password: string) => Promise<AuthUser>
  signUp: (name: string, nik: string, password: string) => Promise<SignUpResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  user: null,
  profile: null,
  refreshProfile: async () => null,
  signIn: async () => ({ id: '', name: '', nik: '', role: 'staff', approved: false, isAdmin: false }),
  signUp: async () => ({ user: null, needsConfirmation: false }),
  signOut: async () => { },
})

function authUserFromProfile(profile: ProfileRow | null): AuthUser | null {
  if (!profile) return null
  return {
    id: profile.id,
    name: profile.name,
    nik: profile.nik,
    role: profile.role,
    approved: profile.approved,
    isAdmin: profile.role === 'admin' && profile.approved,
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (userId: string): Promise<ProfileRow | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw error

    const row = (data as ProfileRow | null) ?? null
    setProfile(row)
    setUser(authUserFromProfile(row))
    return row
  }, [])

  useEffect(() => {
    let active = true

      ; (async () => {
        try {
          const { data } = await supabase.auth.getSession()
          if (!active) return
          setSession(data.session)
          if (data.session) await loadProfile(data.session.user.id)
        } finally {
          if (active) setLoading(false)
        }
      })()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (nextSession) {
        void loadProfile(nextSession.user.id)
      } else {
        setProfile(null)
        setUser(null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [loadProfile])

  const refreshProfile = useCallback(async (): Promise<ProfileRow | null> => {
    if (!session) return null
    return loadProfile(session.user.id)
  }, [loadProfile, session])

  const signIn = useCallback(
    async (name: string, nik: string, password: string): Promise<AuthUser> => {
      const cleanName = name.trim()
      const cleanNik = normalizeNik(nik)

      if (!cleanName || !cleanNik || !password) {
        throw new Error('Name, NIK, and password are required')
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmailForNik(cleanNik),
        password,
      })

      if (error || !data.session) {
        throw new Error('Invalid name, NIK, or password')
      }

      const row = await loadProfile(data.user.id)
      const signedIn = authUserFromProfile(row)
      if (
        !signedIn ||
        normalizeName(row?.name ?? '') !== normalizeName(cleanName) ||
        row?.nik !== cleanNik
      ) {
        await supabase.auth.signOut()
        setSession(null)
        setProfile(null)
        setUser(null)
        throw new Error('Invalid name, NIK, or password')
      }
      setSession(data.session)
      return signedIn
    },
    [loadProfile]
  )

  const signUp = useCallback(
    async (name: string, nik: string, password: string): Promise<SignUpResult> => {
      const cleanName = name.trim()
      const cleanNik = normalizeNik(nik)

      if (!cleanName || !cleanNik || !password) {
        throw new Error('Name, NIK, and password are required')
      }
      if (!/^[a-z0-9]+$/i.test(cleanNik)) {
        throw new Error('NIK may only contain letters and numbers')
      }

      const { data, error } = await supabase.auth.signUp({
        email: authEmailForNik(cleanNik),
        password,
        options: {
          data: { name: cleanName, nik: cleanNik, raw_password: password },
        },
      })

      if (error) {
        if (error.message.toLowerCase().includes('signups not allowed')) {
          throw new Error('Signups are not enabled in Supabase. Contact an admin.')
        }
        throw new Error(error.message)
      }
      if (!data.user) throw new Error('Failed to create account. Please try again.')

      // Ensure raw_password is saved in profile
      try {
        await (supabase as any)
          .from('profiles')
          .update({ raw_password: password })
          .eq('id', data.user.id)
      } catch {
        // Ignore if trigger already populated or network latency
      }

      if (!data.session) {
        return { user: null, needsConfirmation: true }
      }

      setSession(data.session)
      const row = await loadProfile(data.user.id)
      return { user: authUserFromProfile(row), needsConfirmation: false }
    },
    [loadProfile]
  )

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{ session, loading, user, profile, refreshProfile, signIn, signUp, signOut }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
