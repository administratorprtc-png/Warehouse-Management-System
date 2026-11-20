import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const rawKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const rawDomain = import.meta.env.VITE_AUTH_EMAIL_DOMAIN as string | undefined

export const isSupabaseConfigured = Boolean(
  rawUrl &&
  rawKey &&
  rawDomain &&
  rawUrl.trim() !== '' &&
  rawKey.trim() !== '' &&
  rawDomain.trim() !== '' &&
  !rawUrl.includes('your-project-ref')
)

// Fallback to placeholder credentials if .env is not yet configured,
// so module imports do not crash React with a blank white screen.
const supabaseUrl = isSupabaseConfigured ? rawUrl!.trim() : 'https://placeholder-project.supabase.co'
const supabaseAnonKey = isSupabaseConfigured ? rawKey!.trim() : 'placeholder-anon-key'

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
})
