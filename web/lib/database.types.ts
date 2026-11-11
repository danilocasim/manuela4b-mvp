export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      activity_log: {
        Row: {
          actor_id: string | null
          actor_name: string
          at: string
          diff: Json | null
          homeowner_id: number | null
          id: number
          text: string
          type: string
        }
        Insert: {
          actor_id?: string | null
          actor_name?: string
          at?: string
          diff?: Json | null
          homeowner_id?: number | null
          id?: number
          text: string
          type: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string
          at?: string
          diff?: Json | null
          homeowner_id?: number | null
          id?: number
          text?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          archived_at: string | null
          body: string
          id: number
          posted_at: string
          posted_by: string | null
          posted_by_name: string
          title: string
        }
        Insert: {
          archived_at?: string | null
          body: string
          id?: number
          posted_at?: string
          posted_by?: string | null
          posted_by_name: string
          title: string
        }
        Update: {
          archived_at?: string | null
          body?: string
          id?: number
          posted_at?: string
          posted_by?: string | null
          posted_by_name?: string
          title?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          default_due_centavos: number
          due_day: number
          id: boolean
          terms_version: string
        }
        Insert: {
          default_due_centavos?: number
          due_day?: number
          id?: boolean
          terms_version?: string
        }
        Update: {
          default_due_centavos?: number
          due_day?: number
          id?: boolean
          terms_version?: string
        }
        Relationships: []
      }
      applications: {
        Row: {
          homeowner_id: number
          id: number
          id_back_path: string | null
          id_front_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          submitted_at: string
          terms_accepted_at: string
          terms_version: string
          user_id: string | null
        }
        Insert: {
          homeowner_id: number
          id?: number
          id_back_path?: string | null
          id_front_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          terms_accepted_at: string
          terms_version: string
          user_id?: string | null
        }
        Update: {
          homeowner_id?: number
          id?: number
          id_back_path?: string | null
          id_front_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          terms_accepted_at?: string
          terms_version?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applications_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: true
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      dues_rates: {
        Row: {
          created_at: string
          effective_from: string
          homeowner_id: number
          monthly_due_centavos: number
        }
        Insert: {
          created_at?: string
          effective_from: string
          homeowner_id: number
          monthly_due_centavos: number
        }
        Update: {
          created_at?: string
          effective_from?: string
          homeowner_id?: number
          monthly_due_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "dues_rates_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      email_log: {
        Row: {
          at: string
          error: string | null
          id: number
          idempotency_key: string | null
          kind: string
          resend_id: string | null
          status: string
          to_hash: string
        }
        Insert: {
          at?: string
          error?: string | null
          id?: number
          idempotency_key?: string | null
          kind: string
          resend_id?: string | null
          status: string
          to_hash: string
        }
        Update: {
          at?: string
          error?: string | null
          id?: number
          idempotency_key?: string | null
          kind?: string
          resend_id?: string | null
          status?: string
          to_hash?: string
        }
        Relationships: []
      }
      equipment: {
        Row: {
          category: string
          enabled: boolean
          id: number
          name: string
          notes: string
          rate_centavos: number | null
          stock: number
        }
        Insert: {
          category?: string
          enabled?: boolean
          id?: number
          name: string
          notes?: string
          rate_centavos?: number | null
          stock: number
        }
        Update: {
          category?: string
          enabled?: boolean
          id?: number
          name?: string
          notes?: string
          rate_centavos?: number | null
          stock?: number
        }
        Relationships: []
      }
      equipment_booking_items: {
        Row: {
          booking_id: number
          equipment_id: number
          name_snapshot: string
          qty: number
          rate_centavos_snapshot: number
        }
        Insert: {
          booking_id: number
          equipment_id: number
          name_snapshot: string
          qty: number
          rate_centavos_snapshot: number
        }
        Update: {
          booking_id?: number
          equipment_id?: number
          name_snapshot?: string
          qty?: number
          rate_centavos_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "equipment_booking_items_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "equipment_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_booking_items_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_bookings: {
        Row: {
          checkout_ref: string | null
          created_at: string
          days: number | null
          end_date: string
          finance: Database["public"]["Enums"]["eq_finance"]
          homeowner_id: number
          id: number
          mode: Database["public"]["Enums"]["pay_mode"]
          paid_at: string | null
          picked_up_at: string | null
          ref: string
          refunded_centavos: number
          returned_at: string | null
          start_date: string
          state: Database["public"]["Enums"]["eq_state"]
          total_centavos: number
        }
        Insert: {
          checkout_ref?: string | null
          created_at?: string
          days?: number | null
          end_date: string
          finance: Database["public"]["Enums"]["eq_finance"]
          homeowner_id: number
          id?: number
          mode?: Database["public"]["Enums"]["pay_mode"]
          paid_at?: string | null
          picked_up_at?: string | null
          ref: string
          refunded_centavos?: number
          returned_at?: string | null
          start_date: string
          state: Database["public"]["Enums"]["eq_state"]
          total_centavos: number
        }
        Update: {
          checkout_ref?: string | null
          created_at?: string
          days?: number | null
          end_date?: string
          finance?: Database["public"]["Enums"]["eq_finance"]
          homeowner_id?: number
          id?: number
          mode?: Database["public"]["Enums"]["pay_mode"]
          paid_at?: string | null
          picked_up_at?: string | null
          ref?: string
          refunded_centavos?: number
          returned_at?: string | null
          start_date?: string
          state?: Database["public"]["Enums"]["eq_state"]
          total_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "equipment_bookings_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      facilities: {
        Row: {
          active: boolean
          blurb: string
          id: string
          name: string
          venue: string
        }
        Insert: {
          active?: boolean
          blurb?: string
          id: string
          name: string
          venue: string
        }
        Update: {
          active?: boolean
          blurb?: string
          id?: string
          name?: string
          venue?: string
        }
        Relationships: []
      }
      facility_rates: {
        Row: {
          from_hour: number
          rate_centavos: number
        }
        Insert: {
          from_hour: number
          rate_centavos: number
        }
        Update: {
          from_hour?: number
          rate_centavos?: number
        }
        Relationships: []
      }
      feedback: {
        Row: {
          archived_at: string | null
          category: string | null
          created_at: string
          homeowner_id: number
          id: number
          incident_date: string | null
          location: string | null
          message: string
          ref: string | null
          replied_at: string | null
          replied_by: string | null
          reply: string | null
          resident_archived_at: string | null
          status: Database["public"]["Enums"]["feedback_status"]
          subject: string
          type: Database["public"]["Enums"]["feedback_type"]
          urgency: Database["public"]["Enums"]["urgency"] | null
        }
        Insert: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          homeowner_id: number
          id?: number
          incident_date?: string | null
          location?: string | null
          message: string
          ref?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply?: string | null
          resident_archived_at?: string | null
          status?: Database["public"]["Enums"]["feedback_status"]
          subject: string
          type: Database["public"]["Enums"]["feedback_type"]
          urgency?: Database["public"]["Enums"]["urgency"] | null
        }
        Update: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          homeowner_id?: number
          id?: number
          incident_date?: string | null
          location?: string | null
          message?: string
          ref?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply?: string | null
          resident_archived_at?: string | null
          status?: Database["public"]["Enums"]["feedback_status"]
          subject?: string
          type?: Database["public"]["Enums"]["feedback_type"]
          urgency?: Database["public"]["Enums"]["urgency"] | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_photos: {
        Row: {
          caption: string
          feedback_id: number
          id: number
          path: string | null
        }
        Insert: {
          caption?: string
          feedback_id: number
          id?: number
          path?: string | null
        }
        Update: {
          caption?: string
          feedback_id?: number
          id?: number
          path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_photos_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowners: {
        Row: {
          archived_at: string | null
          contact: string | null
          created_at: string
          dues_start: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          emergency_relation: string | null
          first_name: string
          house: string
          id: number
          last_name: string
          legacy_id: string | null
          monthly_due_centavos: number
          ownership: Database["public"]["Enums"]["ownership"]
          prev_status: Database["public"]["Enums"]["homeowner_status"] | null
          status: Database["public"]["Enums"]["homeowner_status"]
          street: Database["public"]["Enums"]["street"]
        }
        Insert: {
          archived_at?: string | null
          contact?: string | null
          created_at?: string
          dues_start?: string | null
          email?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          first_name: string
          house: string
          id?: number
          last_name: string
          legacy_id?: string | null
          monthly_due_centavos?: number
          ownership?: Database["public"]["Enums"]["ownership"]
          prev_status?: Database["public"]["Enums"]["homeowner_status"] | null
          status?: Database["public"]["Enums"]["homeowner_status"]
          street: Database["public"]["Enums"]["street"]
        }
        Update: {
          archived_at?: string | null
          contact?: string | null
          created_at?: string
          dues_start?: string | null
          email?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          emergency_relation?: string | null
          first_name?: string
          house?: string
          id?: number
          last_name?: string
          legacy_id?: string | null
          monthly_due_centavos?: number
          ownership?: Database["public"]["Enums"]["ownership"]
          prev_status?: Database["public"]["Enums"]["homeowner_status"] | null
          status?: Database["public"]["Enums"]["homeowner_status"]
          street?: Database["public"]["Enums"]["street"]
        }
        Relationships: []
      }
      household_members: {
        Row: {
          homeowner_id: number
          id: number
          name: string
          relation: string
        }
        Insert: {
          homeowner_id: number
          id?: number
          name: string
          relation: string
        }
        Update: {
          homeowner_id?: number
          id?: number
          name?: string
          relation?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          at: string
          id: number
          identifier_hash: string
          ip_hash: string
          ok: boolean
        }
        Insert: {
          at?: string
          id?: number
          identifier_hash: string
          ip_hash: string
          ok: boolean
        }
        Update: {
          at?: string
          id?: number
          identifier_hash?: string
          ip_hash?: string
          ok?: boolean
        }
        Relationships: []
      }
      notification_reads: {
        Row: {
          read_until: string
          user_id: string
        }
        Insert: {
          read_until: string
          user_id: string
        }
        Update: {
          read_until?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_attempts: {
        Row: {
          amount_centavos: number
          checkout_id: string | null
          checkout_url: string | null
          created_at: string
          created_by: string
          currency: string
          homeowner_id: number
          id: number
          last_checked_at: string | null
          method: Database["public"]["Enums"]["pay_method"]
          mode: Database["public"]["Enums"]["pay_mode"]
          provider_payment_id: string | null
          purpose: Database["public"]["Enums"]["attempt_purpose"]
          review_reason: string | null
          settled_at: string | null
          status: Database["public"]["Enums"]["attempt_status"]
          target_id: number
        }
        Insert: {
          amount_centavos: number
          checkout_id?: string | null
          checkout_url?: string | null
          created_at?: string
          created_by: string
          currency?: string
          homeowner_id: number
          id?: number
          last_checked_at?: string | null
          method: Database["public"]["Enums"]["pay_method"]
          mode: Database["public"]["Enums"]["pay_mode"]
          provider_payment_id?: string | null
          purpose: Database["public"]["Enums"]["attempt_purpose"]
          review_reason?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["attempt_status"]
          target_id: number
        }
        Update: {
          amount_centavos?: number
          checkout_id?: string | null
          checkout_url?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          homeowner_id?: number
          id?: number
          last_checked_at?: string | null
          method?: Database["public"]["Enums"]["pay_method"]
          mode?: Database["public"]["Enums"]["pay_mode"]
          provider_payment_id?: string | null
          purpose?: Database["public"]["Enums"]["attempt_purpose"]
          review_reason?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["attempt_status"]
          target_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_challenges: {
        Row: {
          attempt_id: number | null
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: number
          last_sent_at: string
          sends: number
          user_id: string
          verified_at: string | null
        }
        Insert: {
          attempt_id?: number | null
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: number
          last_sent_at?: string
          sends?: number
          user_id: string
          verified_at?: string | null
        }
        Update: {
          attempt_id?: number | null
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: number
          last_sent_at?: string
          sends?: number
          user_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_challenges_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "payment_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_centavos: number
          archived_at: string | null
          attempt_id: number | null
          collector_id: string | null
          collector_name: string | null
          created_at: string
          homeowner_id: number
          id: number
          legacy_id: string | null
          method: Database["public"]["Enums"]["pay_method"]
          mode: Database["public"]["Enums"]["pay_mode"]
          notes: string | null
          paid_at: string | null
          period: string
          receipt_no: string | null
          reference: string | null
          resident_archived_at: string | null
          source: Database["public"]["Enums"]["pay_source"]
          status: Database["public"]["Enums"]["pay_status"]
        }
        Insert: {
          amount_centavos: number
          archived_at?: string | null
          attempt_id?: number | null
          collector_id?: string | null
          collector_name?: string | null
          created_at?: string
          homeowner_id: number
          id?: number
          legacy_id?: string | null
          method: Database["public"]["Enums"]["pay_method"]
          mode?: Database["public"]["Enums"]["pay_mode"]
          notes?: string | null
          paid_at?: string | null
          period: string
          receipt_no?: string | null
          reference?: string | null
          resident_archived_at?: string | null
          source: Database["public"]["Enums"]["pay_source"]
          status?: Database["public"]["Enums"]["pay_status"]
        }
        Update: {
          amount_centavos?: number
          archived_at?: string | null
          attempt_id?: number | null
          collector_id?: string | null
          collector_name?: string | null
          created_at?: string
          homeowner_id?: number
          id?: number
          legacy_id?: string | null
          method?: Database["public"]["Enums"]["pay_method"]
          mode?: Database["public"]["Enums"]["pay_mode"]
          notes?: string | null
          paid_at?: string | null
          period?: string
          receipt_no?: string | null
          reference?: string | null
          resident_archived_at?: string | null
          source?: Database["public"]["Enums"]["pay_source"]
          status?: Database["public"]["Enums"]["pay_status"]
        }
        Relationships: [
          {
            foreignKeyName: "payments_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "payment_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          homeowner_id: number | null
          id: string
          phone_e164: string | null
          photo_path: string | null
          role: Database["public"]["Enums"]["app_role"]
          title: string | null
          username: string | null
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          homeowner_id?: number | null
          id: string
          phone_e164?: string | null
          photo_path?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          title?: string | null
          username?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          homeowner_id?: number | null
          id?: string
          phone_e164?: string | null
          photo_path?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          title?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: true
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_counters: {
        Row: {
          last: number
          prefix: string
          year: number
        }
        Insert: {
          last?: number
          prefix: string
          year: number
        }
        Update: {
          last?: number
          prefix?: string
          year?: number
        }
        Relationships: []
      }
      reservations: {
        Row: {
          archived_at: string | null
          created_at: string
          facility_id: string
          holds_slot: boolean | null
          homeowner_id: number
          id: number
          legacy_id: string | null
          method: Database["public"]["Enums"]["pay_method"] | null
          mode: Database["public"]["Enums"]["pay_mode"]
          paid_at: string | null
          paid_centavos: number
          purpose: string | null
          receipt_no: string | null
          ref: string
          resident_name_snapshot: string
          review: string | null
          slot: unknown
          status: Database["public"]["Enums"]["reservation_status"]
          total_centavos: number
          venue: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          facility_id: string
          holds_slot?: boolean | null
          homeowner_id: number
          id?: number
          legacy_id?: string | null
          method?: Database["public"]["Enums"]["pay_method"] | null
          mode?: Database["public"]["Enums"]["pay_mode"]
          paid_at?: string | null
          paid_centavos?: number
          purpose?: string | null
          receipt_no?: string | null
          ref: string
          resident_name_snapshot: string
          review?: string | null
          slot: unknown
          status?: Database["public"]["Enums"]["reservation_status"]
          total_centavos: number
          venue: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          facility_id?: string
          holds_slot?: boolean | null
          homeowner_id?: number
          id?: number
          legacy_id?: string | null
          method?: Database["public"]["Enums"]["pay_method"] | null
          mode?: Database["public"]["Enums"]["pay_mode"]
          paid_at?: string | null
          paid_centavos?: number
          purpose?: string | null
          receipt_no?: string | null
          ref?: string
          resident_name_snapshot?: string
          review?: string | null
          slot?: unknown
          status?: Database["public"]["Enums"]["reservation_status"]
          total_centavos?: number
          venue?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_facility_id_fkey"
            columns: ["facility_id"]
            isOneToOne: false
            referencedRelation: "facilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          error: string | null
          mode: Database["public"]["Enums"]["pay_mode"]
          payload: Json
          processed_at: string | null
          provider_event_id: string
          received_at: string
          type: string
        }
        Insert: {
          error?: string | null
          mode: Database["public"]["Enums"]["pay_mode"]
          payload: Json
          processed_at?: string | null
          provider_event_id: string
          received_at?: string
          type: string
        }
        Update: {
          error?: string | null
          mode?: Database["public"]["Enums"]["pay_mode"]
          payload?: Json
          processed_at?: string | null
          provider_event_id?: string
          received_at?: string
          type?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_period_paid: {
        Row: {
          homeowner_id: number | null
          paid_centavos: number | null
          period: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "homeowners"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _actor_name: { Args: never; Returns: string }
      _fail: { Args: { p_code: string }; Returns: undefined }
      _log: {
        Args: {
          p_diff?: Json
          p_homeowner: number
          p_text: string
          p_type: string
        }
        Returns: undefined
      }
      _month_label: { Args: { p: string }; Returns: string }
      _peso: { Args: { c: number }; Returns: string }
      _rate_start_note: { Args: { p_dues_start: string }; Returns: string }
      _require_active_resident: { Args: never; Returns: number }
      _require_admin: { Args: never; Returns: undefined }
      account_state: { Args: { p_user: string }; Returns: Json }
      admin_save_homeowner: { Args: { p: Json; p_id: number }; Returns: number }
      admin_update_feedback: {
        Args: {
          p_id: number
          p_reply: string
          p_status: Database["public"]["Enums"]["feedback_status"]
        }
        Returns: Json
      }
      approve_application: { Args: { p_homeowner: number }; Returns: Json }
      approve_reservation: { Args: { p_id: number }; Returns: undefined }
      archive_homeowner: {
        Args: { p_archive: boolean; p_id: number }
        Returns: string
      }
      auth_homeowner_id: { Args: never; Returns: number }
      auth_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      book_equipment: {
        Args: { p_end: string; p_items: Json; p_start: string }
        Returns: Json
      }
      create_payment_attempt: {
        Args: {
          p_method: Database["public"]["Enums"]["pay_method"]
          p_mode: Database["public"]["Enums"]["pay_mode"]
          p_purpose: Database["public"]["Enums"]["attempt_purpose"]
          p_target: number
          p_user: string
        }
        Returns: Json
      }
      create_reservation: {
        Args: {
          p_date: string
          p_end: number
          p_facility: string
          p_method: Database["public"]["Enums"]["pay_method"]
          p_purpose: string
          p_start: number
        }
        Returns: Json
      }
      current_period: { Args: never; Returns: string }
      delete_unfinished_checkout: {
        Args: {
          p_id: number
          p_purpose: Database["public"]["Enums"]["attempt_purpose"]
        }
        Returns: boolean
      }
      due_for: {
        Args: { p_homeowner: number; p_period: string }
        Returns: number
      }
      edit_payment: {
        Args: {
          p_amount_centavos: number
          p_id: number
          p_method: Database["public"]["Enums"]["pay_method"]
          p_notes: string
          p_paid_on: string
          p_period: string
          p_reference: string
        }
        Returns: undefined
      }
      eq_committed: {
        Args: { p_eq: number; p_exclude?: number; p_from: string; p_to: string }
        Returns: number
      }
      eq_peak_committed: { Args: { p_eq: number }; Returns: number }
      equipment_transition: {
        Args: { p_action: string; p_id: number }
        Returns: Json
      }
      expire_stale_attempts: { Args: { p_minutes?: number }; Returns: Json }
      get_equipment_commitments: {
        Args: never
        Returns: {
          end_date: string
          id: number
          items: Json
          start_date: string
          state: Database["public"]["Enums"]["eq_state"]
        }[]
      }
      get_occupancy: {
        Args: { p_from: string; p_to: string }
        Returns: {
          end_hour: number
          facility_id: string
          id: number
          paid: boolean
          review: string
          slot_date: string
          start_hour: number
          status: Database["public"]["Enums"]["reservation_status"]
        }[]
      }
      is_active_resident: { Args: never; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      log_id_view: { Args: { p_homeowner: number }; Returns: undefined }
      log_password_reset: { Args: { p_homeowner: number }; Returns: undefined }
      log_reminder: {
        Args: { p_homeowner: number; p_text: string }
        Returns: undefined
      }
      manila_today: { Args: never; Returns: string }
      manila_ts: { Args: { p_date: string; p_hour: number }; Returns: string }
      mark_attempt: {
        Args: {
          p_attempt: number
          p_reason?: string
          p_status: Database["public"]["Enums"]["attempt_status"]
        }
        Returns: undefined
      }
      mark_notifications_read: { Args: { p_until?: string }; Returns: string }
      next_ref: { Args: { p_prefix: string; p_year?: number }; Returns: string }
      normalize_ph_mobile: { Args: { p: string }; Returns: string }
      open_bills: {
        Args: { p_homeowner: number }
        Returns: {
          due_centavos: number
          paid_centavos: number
          period: string
          remaining_centavos: number
        }[]
      }
      post_announcement: {
        Args: { p_body: string; p_title: string }
        Returns: number
      }
      record_admin_payment: {
        Args: {
          p_homeowner: number
          p_method: Database["public"]["Enums"]["pay_method"]
          p_notes: string
          p_paid_on: string
          p_period: string
          p_reference: string
        }
        Returns: Json
      }
      record_equipment_refund: {
        Args: { p_id: number; p_refunded_centavos: number }
        Returns: undefined
      }
      reject_reservation: { Args: { p_id: number }; Returns: undefined }
      remaining_due: {
        Args: { p_homeowner: number; p_period: string }
        Returns: number
      }
      reservation_price: {
        Args: { p_end: number; p_start: number }
        Returns: number
      }
      resolve_login_email: { Args: { p_identifier: string }; Returns: string }
      save_household: {
        Args: {
          p_emergency: Json
          p_homeowner: number
          p_members: Json
          p_ownership: Database["public"]["Enums"]["ownership"]
        }
        Returns: undefined
      }
      set_announcement_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      set_equipment: {
        Args: {
          p_category: string
          p_enabled: boolean
          p_id: number
          p_name: string
          p_notes: string
          p_rate_centavos: number
          p_stock: number
        }
        Returns: number
      }
      set_feedback_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      set_homeowner_status: {
        Args: {
          p_id: number
          p_status: Database["public"]["Enums"]["homeowner_status"]
        }
        Returns: string
      }
      set_monthly_dues: { Args: { p_changes: Json }; Returns: number }
      set_my_feedback_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      set_my_photo: { Args: { p_path: string }; Returns: undefined }
      set_my_receipt_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      set_payment_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      set_reservation_archived: {
        Args: { p_archived: boolean; p_id: number }
        Returns: undefined
      }
      settle_payment_attempt: {
        Args: { p_attempt: number; p_provider: Json }
        Returns: Json
      }
      submit_feedback: {
        Args: {
          p_category: string
          p_incident_date: string
          p_location: string
          p_message: string
          p_subject: string
          p_type: Database["public"]["Enums"]["feedback_type"]
          p_urgency: Database["public"]["Enums"]["urgency"]
        }
        Returns: Json
      }
      unfinished_checkouts: {
        Args: { p_minutes?: number }
        Returns: {
          checkout_ids: string[]
          purpose: Database["public"]["Enums"]["attempt_purpose"]
          target_id: number
        }[]
      }
      update_my_profile: {
        Args: {
          p_contact: string
          p_first: string
          p_house: string
          p_last: string
          p_street: Database["public"]["Enums"]["street"]
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "resident" | "admin"
      attempt_purpose: "dues" | "facility" | "equipment"
      attempt_status: "created" | "paid" | "expired" | "failed" | "review"
      eq_finance:
        | "free"
        | "unpaid"
        | "paid"
        | "partially_refunded"
        | "refund_due"
        | "refunded"
      eq_state:
        | "pending_payment"
        | "confirmed"
        | "checked_out"
        | "returned"
        | "cancel_requested"
        | "cancelled"
        | "payment_review"
      feedback_status: "new" | "in_review" | "resolved"
      feedback_type: "suggestion" | "concern" | "incident"
      homeowner_status: "pending" | "active" | "inactive"
      ownership: "Owner" | "Tenant" | "Caretaker"
      pay_method: "gcash" | "maya" | "cash" | "other"
      pay_mode: "test" | "live"
      pay_source: "paymongo" | "admin"
      pay_status: "paid" | "pending"
      reservation_status: "pending" | "approved" | "rejected"
      street:
        | "Duhat"
        | "Santol"
        | "Mansanas"
        | "Granada"
        | "Guyabano"
        | "Atis"
        | "Ubas"
      urgency: "low" | "medium" | "high"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["resident", "admin"],
      attempt_purpose: ["dues", "facility", "equipment"],
      attempt_status: ["created", "paid", "expired", "failed", "review"],
      eq_finance: [
        "free",
        "unpaid",
        "paid",
        "partially_refunded",
        "refund_due",
        "refunded",
      ],
      eq_state: [
        "pending_payment",
        "confirmed",
        "checked_out",
        "returned",
        "cancel_requested",
        "cancelled",
        "payment_review",
      ],
      feedback_status: ["new", "in_review", "resolved"],
      feedback_type: ["suggestion", "concern", "incident"],
      homeowner_status: ["pending", "active", "inactive"],
      ownership: ["Owner", "Tenant", "Caretaker"],
      pay_method: ["gcash", "maya", "cash", "other"],
      pay_mode: ["test", "live"],
      pay_source: ["paymongo", "admin"],
      pay_status: ["paid", "pending"],
      reservation_status: ["pending", "approved", "rejected"],
      street: [
        "Duhat",
        "Santol",
        "Mansanas",
        "Granada",
        "Guyabano",
        "Atis",
        "Ubas",
      ],
      urgency: ["low", "medium", "high"],
    },
  },
} as const

