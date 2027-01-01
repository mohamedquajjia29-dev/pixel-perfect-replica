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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      advertisements: {
        Row: {
          enabled: boolean
          placement: string
          slot_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          placement: string
          slot_id?: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          placement?: string
          slot_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      api_cache: {
        Row: {
          error: string | null
          fetched_at: string | null
          key: string
          locked_until: string | null
          ok: boolean
          payload: Json | null
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          fetched_at?: string | null
          key: string
          locked_until?: string | null
          ok?: boolean
          payload?: Json | null
        }
        Update: {
          error?: string | null
          fetched_at?: string | null
          key?: string
          locked_until?: string | null
          ok?: boolean
          payload?: Json | null
        }
        Relationships: []
      }
      api_sync_log: {
        Row: {
          created_at: string
          endpoint: string
          error: string | null
          id: number
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint: string
          error?: string | null
          id?: never
          ok: boolean
        }
        Update: {
          created_at?: string
          endpoint?: string
          error?: string | null
          id?: never
          ok?: boolean
        }
        Relationships: []
      }
      broadcasters: {
        Row: {
          competition_id: number | null
          created_at: string
          id: string
          name: string
          published: boolean
          territory: string
          url: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          competition_id?: number | null
          created_at?: string
          id?: string
          name: string
          published?: boolean
          territory?: string
          url: string
          verified?: boolean
        }
        Update: {
          competition_id?: number | null
          created_at?: string
          id?: string
          name?: string
          published?: boolean
          territory?: string
          url?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "broadcasters_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competitions: {
        Row: {
          country_ar: string
          country_fr: string
          created_at: string
          description_ar: string
          description_fr: string
          id: number
          is_popular: boolean
          logo_url: string
          name_ar: string
          name_fr: string
          published: boolean
          season: number
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country_ar?: string
          country_fr?: string
          created_at?: string
          description_ar?: string
          description_fr?: string
          id: number
          is_popular?: boolean
          logo_url?: string
          name_ar: string
          name_fr: string
          published?: boolean
          season: number
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          country_ar?: string
          country_fr?: string
          created_at?: string
          description_ar?: string
          description_fr?: string
          id?: number
          is_popular?: boolean
          logo_url?: string
          name_ar?: string
          name_fr?: string
          published?: boolean
          season?: number
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      fixtures: {
        Row: {
          away_goals: number | null
          away_logo: string
          away_name: string
          away_team_id: number
          competition_id: number
          elapsed: number | null
          home_goals: number | null
          home_logo: string
          home_name: string
          home_team_id: number
          id: number
          is_featured: boolean
          kickoff_at: string
          round: string
          season: number
          status_short: string
          synced_at: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          away_goals?: number | null
          away_logo?: string
          away_name: string
          away_team_id: number
          competition_id: number
          elapsed?: number | null
          home_goals?: number | null
          home_logo?: string
          home_name: string
          home_team_id: number
          id: number
          is_featured?: boolean
          kickoff_at: string
          round?: string
          season: number
          status_short?: string
          synced_at?: string
          venue?: string
        }
        Update: {
          away_goals?: number | null
          away_logo?: string
          away_name?: string
          away_team_id?: number
          competition_id?: number
          elapsed?: number | null
          home_goals?: number | null
          home_logo?: string
          home_name?: string
          home_team_id?: number
          id?: number
          is_featured?: boolean
          kickoff_at?: string
          round?: string
          season?: number
          status_short?: string
          synced_at?: string
          venue?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixtures_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      match_events: {
        Row: {
          assist: string
          detail: string
          extra_minute: number | null
          fixture_id: number
          id: string
          minute: number | null
          player: string
          sort_index: number
          team_id: number | null
          type: string
        }
        ComputedFields: never
        Insert: {
          assist?: string
          detail?: string
          extra_minute?: number | null
          fixture_id: number
          id?: string
          minute?: number | null
          player?: string
          sort_index?: number
          team_id?: number | null
          type?: string
        }
        Update: {
          assist?: string
          detail?: string
          extra_minute?: number | null
          fixture_id?: number
          id?: string
          minute?: number | null
          player?: string
          sort_index?: number
          team_id?: number | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_events_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      match_statistics: {
        Row: {
          fixture_id: number
          stats: NonNullable<Json>
          synced_at: string
          team_id: number
        }
        ComputedFields: never
        Insert: {
          fixture_id: number
          stats?: NonNullable<Json>
          synced_at?: string
          team_id: number
        }
        Update: {
          fixture_id?: number
          stats?: NonNullable<Json>
          synced_at?: string
          team_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_statistics_fixture_id_fkey"
            columns: ["fixture_id"]
            isOneToOne: false
            referencedRelation: "fixtures"
            referencedColumns: ["id"]
          },
        ]
      }
      pages: {
        Row: {
          body_ar: string
          body_fr: string
          published: boolean
          slug: string
          sort_order: number
          title_ar: string
          title_fr: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_ar?: string
          body_fr?: string
          published?: boolean
          slug: string
          sort_order?: number
          title_ar: string
          title_fr: string
          updated_at?: string
        }
        Update: {
          body_ar?: string
          body_fr?: string
          published?: boolean
          slug?: string
          sort_order?: number
          title_ar?: string
          title_fr?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      standings: {
        Row: {
          competition_id: number
          drawn: number
          goal_diff: number
          goals_against: number
          goals_for: number
          group_name: string
          lost: number
          played: number
          points: number
          rank: number
          season: number
          synced_at: string
          team_id: number
          team_logo: string
          team_name: string
          won: number
          zone: string
        }
        ComputedFields: never
        Insert: {
          competition_id: number
          drawn?: number
          goal_diff?: number
          goals_against?: number
          goals_for?: number
          group_name?: string
          lost?: number
          played?: number
          points?: number
          rank: number
          season: number
          synced_at?: string
          team_id: number
          team_logo?: string
          team_name: string
          won?: number
          zone?: string
        }
        Update: {
          competition_id?: number
          drawn?: number
          goal_diff?: number
          goals_against?: number
          goals_for?: number
          group_name?: string
          lost?: number
          played?: number
          points?: number
          rank?: number
          season?: number
          synced_at?: string
          team_id?: number
          team_logo?: string
          team_name?: string
          won?: number
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "standings_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          country: string
          id: number
          logo_url: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string
          id: number
          logo_url?: string
          name: string
          updated_at?: string
        }
        Update: {
          country?: string
          id?: number
          logo_url?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_refresh: {
        Args: { _key: string; _ttl_seconds: number }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
