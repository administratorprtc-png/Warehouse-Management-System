import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { authEmailForNik, describeAuthError, normalizeName, normalizeNik } from '../lib/auth'
import type { Session } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'

type ProfileRow = Database['public']['Tables']['profiles']['Row']

export interface AuthUser {
  id: string
  name: string
  nik: string
  role: 'staff' | 'admin' | 'user-desktop' | 'admin-pc' | 'super-admin'
  approved: boolean
  isAdmin: boolean
  isAdminPc: boolean
  isSuperAdmin: boolean
  isUserDesktop: boolean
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
  signIn: async () => ({ id: '', name: '', nik: '', role: 'staff', approved: false, isAdmin: false, isAdminPc: false, isSuperAdmin: false, isUserDesktop: false }),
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
    isAdminPc: profile.role === 'admin-pc' && profile.approved,
    isSuperAdmin: profile.role === 'super-admin' && profile.approved,
    isUserDesktop: profile.role === 'user-desktop',
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const authOpRef = useRef<'signin' | 'signup' | null>(null)

  const fetchProfile = useCallback(async (userId: string): Promise<ProfileRow | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw error

    return (data as ProfileRow | null) ?? null
  }, [])

  const loadProfile = useCallback(async (userId: string): Promise<ProfileRow | null> => {
    const row = await fetchProfile(userId)
    setProfile(row)
    setUser(authUserFromProfile(row))
    return row
  }, [fetchProfile])

  useEffect(() => {
    let active = true

      ; (async () => {
        try {
          const { data } = await supabase.auth.getSession()
          if (!active) return
          if (data.session) {
            await loadProfile(data.session.user.id)
            if (!active) return
          }
          setSession(data.session)
        } finally {
          if (active) setLoading(false)
        }
      })()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (authOpRef.current) return

      if (!nextSession) {
        setSession(null)
        setProfile(null)
        setUser(null)
        return
      }

      if (event === 'TOKEN_REFRESHED') {
        setSession(nextSession)
        return
      }

      setLoading(true)
      void loadProfile(nextSession.user.id)
        .then(() => {
          setSession(nextSession)
        })
        .catch(() => {
          setSession(null)
          setProfile(null)
          setUser(null)
        })
        .finally(() => {
          setLoading(false)
        })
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

      authOpRef.current = 'signin'
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: authEmailForNik(cleanNik),
          password,
        })

        if (error) {
          throw new Error(describeAuthError(error))
        }
        if (!data.session) {
          throw new Error('Invalid name, NIK, or password')
        }

        const row = await fetchProfile(data.user.id)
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

        if (!signedIn.approved) {
          await supabase.auth.signOut()
          setSession(null)
          setProfile(null)
          setUser(null)
          throw new Error('Your account is not approved yet. Wait for admin approval.')
        }

        setProfile(row)
        setUser(signedIn)
        setSession(data.session)
        return signedIn
      } finally {
        authOpRef.current = null
      }
    },
    [fetchProfile]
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

      authOpRef.current = 'signup'
      try {
        const { data, error } = await supabase.auth.signUp({
          email: authEmailForNik(cleanNik),
          password,
          options: {
            data: { name: cleanName, nik: cleanNik },
          },
        })

        if (error) {
          if (error.message.toLowerCase().includes('signups not allowed')) {
            throw new Error('Registration is disabled in Supabase. Contact an administrator.')
          }
          throw new Error(describeAuthError(error))
        }
        if (!data.user) throw new Error('Failed to create account. Please try again.')

        if (!data.session) {
          return { user: null, needsConfirmation: true }
        }

        const row = await fetchProfile(data.user.id)
        const signedUp = authUserFromProfile(row)
        setProfile(row)
        setUser(signedUp)
        setSession(data.session)
        return { user: signedUp, needsConfirmation: false }
      } finally {
        authOpRef.current = null
      }
    },
    [fetchProfile]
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
