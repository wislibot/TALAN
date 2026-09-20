/**
 * GENERATED FILE — do not edit by hand.
 *
 * Regenerate after any schema change:
 *   npx supabase gen types typescript --project-id kjxavwrbfwkxvzskxfgw
 *
 * Its value is that a column rename in Postgres becomes a TypeScript error here
 * rather than a silently-null field on somebody's trip.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '14.5'
  }
  public: {
    Tables: {
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
        }
        Relationships: []
      }
      report_routes: {
        Row: {
          ascent_m: number | null
          coords: Json
          created_at: string
          distance_m: number | null
          point_count: number
          report_id: string
          trimmed_m: number
        }
        Insert: {
          ascent_m?: number | null
          coords: Json
          created_at?: string
          distance_m?: number | null
          point_count: number
          report_id: string
          trimmed_m?: number
        }
        Update: {
          ascent_m?: number | null
          coords?: Json
          created_at?: string
          distance_m?: number | null
          point_count?: number
          report_id?: string
          trimmed_m?: number
        }
        Relationships: [
          {
            foreignKeyName: 'report_routes_report_id_fkey'
            columns: ['report_id']
            isOneToOne: true
            referencedRelation: 'trip_reports'
            referencedColumns: ['id']
          },
        ]
      }
      report_useful: {
        Row: {
          created_at: string
          report_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          report_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          report_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'report_useful_report_id_fkey'
            columns: ['report_id']
            isOneToOne: false
            referencedRelation: 'trip_reports'
            referencedColumns: ['id']
          },
        ]
      }
      saved_routes: {
        Row: {
          ascent_m: number | null
          coords: Json
          created_at: string
          distance_m: number | null
          id: string
          name: string
          point_count: number
          source_report_id: string | null
          user_id: string
        }
        Insert: {
          ascent_m?: number | null
          coords: Json
          created_at?: string
          distance_m?: number | null
          id?: string
          name: string
          point_count: number
          source_report_id?: string | null
          user_id: string
        }
        Update: {
          ascent_m?: number | null
          coords?: Json
          created_at?: string
          distance_m?: number | null
          id?: string
          name?: string
          point_count?: number
          source_report_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'saved_routes_source_report_id_fkey'
            columns: ['source_report_id']
            isOneToOne: false
            referencedRelation: 'trip_reports'
            referencedColumns: ['id']
          },
        ]
      }
      saved_trails: {
        Row: {
          created_at: string
          trail_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          trail_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          trail_id?: string
          user_id?: string
        }
        Relationships: []
      }
      trip_checkins: {
        Row: {
          accuracy_m: number | null
          altitude_m: number | null
          checked_in_at: string
          created_at: string
          id: string
          lat: number | null
          lng: number | null
          local_id: string
          trip_id: string
          user_id: string
        }
        Insert: {
          accuracy_m?: number | null
          altitude_m?: number | null
          checked_in_at: string
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          local_id: string
          trip_id: string
          user_id: string
        }
        Update: {
          accuracy_m?: number | null
          altitude_m?: number | null
          checked_in_at?: string
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          local_id?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_checkins_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trip_reports: {
        Row: {
          ascent_m: number | null
          body: string | null
          check_ins: number
          created_at: string
          distance_m: number | null
          has_route: boolean
          heads_up: string | null
          id: string
          local_session_id: string | null
          moving_ms: number | null
          activity: string | null
          out_ms: number | null
          place: string | null
          safe: boolean
          title: string
          trail: Json | null
          trail_id: string | null
          trip_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          ascent_m?: number | null
          body?: string | null
          check_ins?: number
          created_at?: string
          distance_m?: number | null
          has_route?: boolean
          heads_up?: string | null
          id?: string
          local_session_id?: string | null
          moving_ms?: number | null
          activity?: string | null
          out_ms?: number | null
          place?: string | null
          safe?: boolean
          title: string
          trail?: Json | null
          trail_id?: string | null
          trip_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          ascent_m?: number | null
          body?: string | null
          check_ins?: number
          created_at?: string
          distance_m?: number | null
          has_route?: boolean
          heads_up?: string | null
          id?: string
          local_session_id?: string | null
          moving_ms?: number | null
          activity?: string | null
          out_ms?: number | null
          place?: string | null
          safe?: boolean
          title?: string
          trail?: Json | null
          trail_id?: string | null
          trip_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_reports_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trip_shares: {
        Row: {
          created_at: string
          revoked_at: string | null
          token: string
          trip_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          revoked_at?: string | null
          token?: string
          trip_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          revoked_at?: string | null
          token?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_shares_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: true
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trips: {
        Row: {
          check_in_count: number
          completed_at: string | null
          created_at: string
          extra_hours: number
          grace_hours: number
          id: string
          last_check_in_at: string | null
          local_id: string
          return_at: string | null
          return_text: string | null
          start_at: string | null
          start_text: string | null
          status: string
          trail: Json
          trip_name: string | null
          trusted_contact: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          check_in_count?: number
          completed_at?: string | null
          created_at?: string
          extra_hours?: number
          grace_hours?: number
          id?: string
          last_check_in_at?: string | null
          local_id: string
          return_at?: string | null
          return_text?: string | null
          start_at?: string | null
          start_text?: string | null
          status: string
          trail: Json
          trip_name?: string | null
          trusted_contact?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          check_in_count?: number
          completed_at?: string | null
          created_at?: string
          extra_hours?: number
          grace_hours?: number
          id?: string
          last_check_in_at?: string | null
          local_id?: string
          return_at?: string | null
          return_text?: string | null
          start_at?: string | null
          start_text?: string | null
          status?: string
          trail?: Json
          trip_name?: string | null
          trusted_contact?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_shared_trip: {
        Args: { share_token: string }
        Returns: {
          check_in_count: number
          completed_at: string
          extra_hours: number
          grace_hours: number
          is_overdue: boolean
          last_check_in_at: string
          last_fix_at: string
          last_lat: number
          last_lng: number
          return_at: string
          return_text: string
          start_text: string
          status: string
          trail: Json
          trail_name: string
          trip_name: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database['public']

export type Tables<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Row']

export type TablesInsert<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Insert']

export type TablesUpdate<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Update']

/** The narrow projection the stay-behind contact's page reads. */
export type SharedTrip = DefaultSchema['Functions']['get_shared_trip']['Returns'][number]
