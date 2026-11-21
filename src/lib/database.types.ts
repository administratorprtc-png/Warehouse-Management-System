// Auto-generated Supabase database types.
// Update with: npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          name: string
          nik: string
          role: 'staff' | 'admin'
          approved: boolean
          raw_password: string | null
          created_at: string
        }
        Insert: {
          id: string
          name: string
          nik: string
          role?: 'staff' | 'admin'
          approved?: boolean
          raw_password?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          nik?: string
          role?: 'staff' | 'admin'
          approved?: boolean
          raw_password?: string | null
          created_at?: string
        }
      }
      locators: {
        Row: {
          id: string
          code: string
          description: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          code: string
          description?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          code?: string
          description?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
      }
      items: {
        Row: {
          id: string
          locator_id: string
          item_name: string
          qty: number
          unique_id: string | null
          is_manual: boolean
          md_date: string | null
          user_nik: string | null
          user_name: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          locator_id: string
          item_name: string
          qty: number
          unique_id?: string | null
          is_manual?: boolean
          md_date?: string | null
          user_nik?: string | null
          user_name?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          locator_id?: string
          item_name?: string
          qty?: number
          unique_id?: string | null
          is_manual?: boolean
          md_date?: string | null
          user_nik?: string | null
          user_name?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_set_user: {
        Args: { user_id: string; approved: boolean; role: 'staff' | 'admin' }
        Returns: undefined
      }
      admin_delete_locator: {
        Args: { locator_id: string }
        Returns: undefined
      }
      get_locator_summary: {
        Args: Record<PropertyKey, never>
        Returns: Array<{
          id: string
          code: string
          description: string | null
          item_count: number
          total_qty: number
          last_item_name: string | null
          last_updated: string
          expired_count: number
          manual_count: number
        }>
      }
    }
    Enums: {
      [_ in never]: never
    }
  }
}
