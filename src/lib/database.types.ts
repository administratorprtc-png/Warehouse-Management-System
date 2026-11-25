// Auto-generated Supabase database types.
// Extended to support Outbound Transactions & Item Relocations (006)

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
          status: 'in_storage' | 'dispatched' | 'transferred'
          dispatched_at: string | null
          dispatched_by: string | null
          dispatch_note: string | null
          keterangan: string | null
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
          status?: 'in_storage' | 'dispatched' | 'transferred'
          dispatched_at?: string | null
          dispatched_by?: string | null
          dispatch_note?: string | null
          keterangan?: string | null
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
          status?: 'in_storage' | 'dispatched' | 'transferred'
          dispatched_at?: string | null
          dispatched_by?: string | null
          dispatch_note?: string | null
          keterangan?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
      }
      outbound_transactions: {
        Row: {
          id: string
          item_id: string
          locator_id: string
          item_name: string
          qty: number
          unique_id: string | null
          md_date: string | null
          is_expired: boolean
          order_number: string | null
          destination: string | null
          note: string | null
          user_nik: string
          user_name: string
          created_at: string
        }
        Insert: {
          id?: string
          item_id: string
          locator_id: string
          item_name: string
          qty: number
          unique_id?: string | null
          md_date?: string | null
          is_expired?: boolean
          order_number?: string | null
          destination?: string | null
          note?: string | null
          user_nik: string
          user_name: string
          created_at?: string
        }
        Update: {
          id?: string
          item_id?: string
          locator_id?: string
          item_name?: string
          qty?: number
          unique_id?: string | null
          md_date?: string | null
          is_expired?: boolean
          order_number?: string | null
          destination?: string | null
          note?: string | null
          user_nik?: string
          user_name?: string
          created_at?: string
        }
      }
      item_relocations: {
        Row: {
          id: string
          item_id: string
          from_locator_id: string
          to_locator_id: string
          item_name: string
          unique_id: string | null
          qty: number
          user_nik: string
          user_name: string
          note: string | null
          created_at: string
        }
        Insert: {
          id?: string
          item_id: string
          from_locator_id: string
          to_locator_id: string
          item_name: string
          unique_id?: string | null
          qty: number
          user_nik: string
          user_name: string
          note?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          item_id?: string
          from_locator_id?: string
          to_locator_id?: string
          item_name?: string
          unique_id?: string | null
          qty?: number
          user_nik?: string
          user_name?: string
          note?: string | null
          created_at?: string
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
      admin_delete_user: {
        Args: { target_user_id: string }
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
      dispatch_item: {
        Args: {
          p_item_id: string
          p_qty: number
          p_order_number: string | null
          p_destination: string | null
          p_note: string | null
        }
        Returns: undefined
      }
      relocate_item: {
        Args: {
          p_item_id: string
          p_to_locator_id: string
          p_qty: number
          p_note: string | null
        }
        Returns: undefined
      }
      scan_item: {
        Args: {
          p_locator_id: string
          p_item_name: string
          p_qty: number
          p_unique_id: string
          p_md_date?: string | null
        }
        Returns: Database['public']['Tables']['items']['Row']
      }
    }
    Enums: {
      [_ in never]: never
    }
  }
}
