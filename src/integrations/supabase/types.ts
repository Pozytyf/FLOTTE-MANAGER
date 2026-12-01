export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      app_runtime_config: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          id: string
          legal_name: string | null
          name: string
          ncc: string | null
          owner_user_id: string | null
          phone: string | null
          plan_code: string
          plan_expires_at: string | null
          rccm: string | null
          status: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          name: string
          ncc?: string | null
          owner_user_id?: string | null
          phone?: string | null
          plan_code?: string
          plan_expires_at?: string | null
          rccm?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          name?: string
          ncc?: string | null
          owner_user_id?: string | null
          phone?: string | null
          plan_code?: string
          plan_expires_at?: string | null
          rccm?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          company_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: string
          status: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          company_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          company_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_members: {
        Row: {
          company_id: string
          created_at: string
          id: string
          invited_email: string | null
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          invited_email?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          invited_email?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          alert_days: number | null
          created_at: string
          doc_type: string
          driver_id: string | null
          expiry_date: string | null
          file_path: string
          file_url: string
          id: string
          name: string
          updated_at: string
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          alert_days?: number | null
          created_at?: string
          doc_type: string
          driver_id?: string | null
          expiry_date?: string | null
          file_path: string
          file_url: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          alert_days?: number | null
          created_at?: string
          doc_type?: string
          driver_id?: string | null
          expiry_date?: string | null
          file_path?: string
          file_url?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          assigned_vehicle_id: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          license_expiry: string | null
          license_number: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_vehicle_id?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          license_expiry?: string | null
          license_number?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_vehicle_id?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          license_expiry?: string | null
          license_number?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drivers_assigned_vehicle_id_fkey"
            columns: ["assigned_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          date: string
          description: string | null
          id: string
          recurring_expense_id: string | null
          shift_id: string | null
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          date: string
          description?: string | null
          id?: string
          recurring_expense_id?: string | null
          shift_id?: string | null
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          recurring_expense_id?: string | null
          shift_id?: string | null
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_recurring_expense_id_fkey"
            columns: ["recurring_expense_id"]
            isOneToOne: false
            referencedRelation: "recurring_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      incomes: {
        Row: {
          amount: number
          created_at: string
          date: string
          id: string
          notes: string | null
          payment_method: string
          shift_id: string | null
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          date: string
          id?: string
          notes?: string | null
          payment_method: string
          shift_id?: string | null
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          id?: string
          notes?: string | null
          payment_method?: string
          shift_id?: string | null
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incomes_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          client_address: string | null
          client_email: string | null
          client_name: string
          client_ncc: string | null
          client_phone: string | null
          client_rccm: string | null
          client_siret: string | null
          created_at: string
          due_date: string | null
          id: string
          invoice_number: string
          issue_date: string
          items: Json
          notes: string | null
          status: string
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
          user_id: string
        }
        Insert: {
          client_address?: string | null
          client_email?: string | null
          client_name: string
          client_ncc?: string | null
          client_phone?: string | null
          client_rccm?: string | null
          client_siret?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number: string
          issue_date?: string
          items?: Json
          notes?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          client_address?: string | null
          client_email?: string | null
          client_name?: string
          client_ncc?: string | null
          client_phone?: string | null
          client_rccm?: string | null
          client_siret?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string
          items?: Json
          notes?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      maintenance: {
        Row: {
          cost: number
          created_at: string
          date: string
          id: string
          last_oil_change_km: number | null
          next_oil_change_km: number | null
          notes: string | null
          oil_change_interval: number | null
          status: string
          type: string
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          cost: number
          created_at?: string
          date: string
          id?: string
          last_oil_change_km?: number | null
          next_oil_change_km?: number | null
          notes?: string | null
          oil_change_interval?: number | null
          status?: string
          type: string
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          cost?: number
          created_at?: string
          date?: string
          id?: string
          last_oil_change_km?: number | null
          next_oil_change_km?: number | null
          notes?: string | null
          oil_change_interval?: number | null
          status?: string
          type?: string
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          channel: string
          created_at: string
          error: string | null
          id: string
          kind: string
          ref_key: string
          status: string
          user_id: string
        }
        Insert: {
          channel: string
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          ref_key: string
          status: string
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          ref_key?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          created_at: string
          email_enabled: boolean
          id: string
          notification_email: string | null
          notify_documents: boolean
          notify_income: boolean
          notify_inspection: boolean
          notify_insurance: boolean
          notify_oil_change: boolean
          notify_payment_late: boolean
          notify_payment_reminder: boolean
          notify_recurring: boolean
          payment_frequency: string
          payment_weekday: number
          recurring_reminder_days: number
          updated_at: string
          user_id: string
          whatsapp_enabled: boolean
          whatsapp_number: string | null
        }
        Insert: {
          created_at?: string
          email_enabled?: boolean
          id?: string
          notification_email?: string | null
          notify_documents?: boolean
          notify_income?: boolean
          notify_inspection?: boolean
          notify_insurance?: boolean
          notify_oil_change?: boolean
          notify_payment_late?: boolean
          notify_payment_reminder?: boolean
          notify_recurring?: boolean
          payment_frequency?: string
          payment_weekday?: number
          recurring_reminder_days?: number
          updated_at?: string
          user_id: string
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
        }
        Update: {
          created_at?: string
          email_enabled?: boolean
          id?: string
          notification_email?: string | null
          notify_documents?: boolean
          notify_income?: boolean
          notify_inspection?: boolean
          notify_insurance?: boolean
          notify_oil_change?: boolean
          notify_payment_late?: boolean
          notify_payment_reminder?: boolean
          notify_recurring?: boolean
          payment_frequency?: string
          payment_weekday?: number
          recurring_reminder_days?: number
          updated_at?: string
          user_id?: string
          whatsapp_enabled?: boolean
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          first_name: string | null
          id: string
          last_name: string | null
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      recurring_expenses: {
        Row: {
          active: boolean
          amount: number
          category: string
          created_at: string
          description: string | null
          end_date: string | null
          frequency: string
          id: string
          next_due_date: string
          occurrences_count: number
          skip_before: string | null
          start_date: string
          updated_at: string
          user_id: string
          vehicle_id: string | null
        }
        Insert: {
          active?: boolean
          amount: number
          category: string
          created_at?: string
          description?: string | null
          end_date?: string | null
          frequency: string
          id?: string
          next_due_date?: string
          occurrences_count?: number
          skip_before?: string | null
          start_date?: string
          updated_at?: string
          user_id: string
          vehicle_id?: string | null
        }
        Update: {
          active?: boolean
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          end_date?: string | null
          frequency?: string
          id?: string
          next_due_date?: string
          occurrences_count?: number
          skip_before?: string | null
          start_date?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          created_at: string
          driver_id: string | null
          end_mileage: number | null
          end_time: string | null
          fuel_cost: number
          id: string
          notes: string | null
          start_mileage: number
          start_time: string
          status: string
          total_revenue: number
          updated_at: string
          user_id: string
          vehicle_id: string
        }
        Insert: {
          created_at?: string
          driver_id?: string | null
          end_mileage?: number | null
          end_time?: string | null
          fuel_cost?: number
          id?: string
          notes?: string | null
          start_mileage?: number
          start_time?: string
          status?: string
          total_revenue?: number
          updated_at?: string
          user_id: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          driver_id?: string | null
          end_mileage?: number | null
          end_time?: string | null
          fuel_cost?: number
          id?: string
          notes?: string | null
          start_mileage?: number
          start_time?: string
          status?: string
          total_revenue?: number
          updated_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          months: number
          plan: string
          provider_payload: Json | null
          status: string
          transaction_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          months?: number
          plan: string
          provider_payload?: Json | null
          status?: string
          transaction_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          months?: number
          plan?: string
          provider_payload?: Json | null
          status?: string
          transaction_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          annual_discount_percent: number
          badge_label: string | null
          code: string
          created_at: string
          currency: string
          description: string | null
          features: Json
          is_active: boolean
          max_companies: number | null
          max_drivers: number | null
          max_users: number | null
          max_vehicles: number | null
          monthly_price: number
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          annual_discount_percent?: number
          badge_label?: string | null
          code: string
          created_at?: string
          currency?: string
          description?: string | null
          features?: Json
          is_active?: boolean
          max_companies?: number | null
          max_drivers?: number | null
          max_users?: number | null
          max_vehicles?: number | null
          monthly_price?: number
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          annual_discount_percent?: number
          badge_label?: string | null
          code?: string
          created_at?: string
          currency?: string
          description?: string | null
          features?: Json
          is_active?: boolean
          max_companies?: number | null
          max_drivers?: number | null
          max_users?: number | null
          max_vehicles?: number | null
          monthly_price?: number
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          created_at: string
          current_period_end: string | null
          id: string
          plan: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_period_end?: string | null
          id?: string
          plan?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          id?: string
          plan?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_alert_settings: {
        Row: {
          created_at: string
          id: string
          inspection_alert_days: number | null
          insurance_alert_days: number | null
          license_alert_days: number | null
          oil_change_alert_days: number | null
          push_enabled: boolean | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          inspection_alert_days?: number | null
          insurance_alert_days?: number | null
          license_alert_days?: number | null
          oil_change_alert_days?: number | null
          push_enabled?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          inspection_alert_days?: number | null
          insurance_alert_days?: number | null
          license_alert_days?: number | null
          oil_change_alert_days?: number | null
          push_enabled?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicle_gps_devices: {
        Row: {
          created_at: string
          distance_remainder_km: number
          id: string
          imei: string
          is_active: boolean
          last_latitude: number | null
          last_longitude: number | null
          last_seen_at: string | null
          provider: string
          updated_at: string
          user_id: string
          vehicle_id: string
        }
        Insert: {
          created_at?: string
          distance_remainder_km?: number
          id?: string
          imei: string
          is_active?: boolean
          last_latitude?: number | null
          last_longitude?: number | null
          last_seen_at?: string | null
          provider?: string
          updated_at?: string
          user_id: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          distance_remainder_km?: number
          id?: string
          imei?: string
          is_active?: boolean
          last_latitude?: number | null
          last_longitude?: number | null
          last_seen_at?: string | null
          provider?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_gps_devices_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: true
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_gps_imports: {
        Row: {
          content_hash: string
          created_at: string
          distance_km: number
          ended_at: string
          file_name: string
          id: string
          ignored_segments: number
          mileage_added: number
          point_count: number
          source: string
          started_at: string
          user_id: string
          vehicle_id: string
        }
        Insert: {
          content_hash: string
          created_at?: string
          distance_km?: number
          ended_at: string
          file_name: string
          id?: string
          ignored_segments?: number
          mileage_added?: number
          point_count: number
          source: string
          started_at: string
          user_id: string
          vehicle_id: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          distance_km?: number
          ended_at?: string
          file_name?: string
          id?: string
          ignored_segments?: number
          mileage_added?: number
          point_count?: number
          source?: string
          started_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_gps_imports_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_gps_points: {
        Row: {
          created_at: string
          id: string
          import_id: string
          latitude: number
          longitude: number
          recorded_at: string
          user_id: string
          vehicle_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          import_id: string
          latitude: number
          longitude: number
          recorded_at: string
          user_id: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          id?: string
          import_id?: string
          latitude?: number
          longitude?: number
          recorded_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_gps_points_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "vehicle_gps_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_gps_points_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          assigned_driver_id: string | null
          created_at: string
          id: string
          insurance_expiry: string | null
          mileage: number
          model: string
          monthly_insurance_cost: number | null
          monthly_lease_cost: number | null
          next_oil_change: number | null
          plate_number: string
          purchase_price: number | null
          technical_inspection_expiry: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_driver_id?: string | null
          created_at?: string
          id?: string
          insurance_expiry?: string | null
          mileage?: number
          model: string
          monthly_insurance_cost?: number | null
          monthly_lease_cost?: number | null
          next_oil_change?: number | null
          plate_number: string
          purchase_price?: number | null
          technical_inspection_expiry?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_driver_id?: string | null
          created_at?: string
          id?: string
          insurance_expiry?: string | null
          mileage?: number
          model?: string
          monthly_insurance_cost?: number | null
          monthly_lease_cost?: number | null
          next_oil_change?: number | null
          plate_number?: string
          purchase_price?: number | null
          technical_inspection_expiry?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_assigned_driver_id_fkey"
            columns: ["assigned_driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      call_notification_function: { Args: { p_body: Json }; Returns: undefined }
      close_shift: {
        Args: {
          p_day: string
          p_end_mileage: number
          p_fuel: number
          p_notes: string
          p_revenue: number
          p_shift_id: string
        }
        Returns: Json
      }
      effective_plan: { Args: { _user_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_vehicle_gps_history: {
        Args: {
          p_content_hash: string
          p_file_name: string
          p_points: Json
          p_source: string
          p_update_mileage: boolean
          p_vehicle_id: string
        }
        Returns: Json
      }
      plan_vehicle_limit: { Args: { _plan: string }; Returns: number }
      process_recurring_expenses: { Args: never; Returns: number }
      recurring_due_date: {
        Args: { p_frequency: string; p_index: number; p_start: string }
        Returns: string
      }
      register_teltonika_device: {
        Args: { p_imei: string; p_vehicle_id: string }
        Returns: Json
      }
      unregister_teltonika_device: {
        Args: { p_vehicle_id: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "driver"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "driver"],
    },
  },
} as const
