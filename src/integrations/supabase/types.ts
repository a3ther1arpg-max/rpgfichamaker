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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_secrets: {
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
      feedback: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          name: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          message: string
          name?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          name?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      characters: {
        Row: {
          is_public: boolean
          created_at: string
          data: Json
          id: string
          kind: string
          name: string
          public_token: string | null
          system: string | null
          thread_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          is_public?: boolean
          created_at?: string
          data?: Json
          id?: string
          kind?: string
          name: string
          public_token?: string | null
          system?: string | null
          thread_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          is_public?: boolean
          created_at?: string
          data?: Json
          id?: string
          kind?: string
          name?: string
          public_token?: string | null
          system?: string | null
          thread_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "characters_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
        ]
      }
      combat_members: {
        Row: {
          character_id: string | null
          combat_id: string
          display_name: string | null
          joined_at: string
          user_id: string
        }
        Insert: {
          character_id?: string | null
          combat_id: string
          display_name?: string | null
          joined_at?: string
          user_id: string
        }
        Update: {
          character_id?: string | null
          combat_id?: string
          display_name?: string | null
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "combat_members_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "characters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "combat_members_combat_id_fkey"
            columns: ["combat_id"]
            isOneToOne: false
            referencedRelation: "combats"
            referencedColumns: ["id"]
          },
        ]
      }
      combat_messages: {
        Row: {
          combat_id: string
          content: string
          created_at: string
          id: string
          role: string
        }
        Insert: {
          combat_id: string
          content: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          combat_id?: string
          content?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "combat_messages_combat_id_fkey"
            columns: ["combat_id"]
            isOneToOne: false
            referencedRelation: "combats"
            referencedColumns: ["id"]
          },
        ]
      }
      combats: {
        Row: {
          created_at: string
          id: string
          invite_code: string | null
          state: Json
          system: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          invite_code?: string | null
          state?: Json
          system?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invite_code?: string | null
          state?: Json
          system?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      document_chunks: {
        Row: {
          chunk_index: number
          claimed_at: string | null
          content: string
          document_id: string
          embedding: string | null
          id: string
          page: number | null
          user_id: string
        }
        Insert: {
          chunk_index: number
          claimed_at?: string | null
          content: string
          document_id: string
          embedding?: string | null
          id?: string
          page?: number | null
          user_id: string
        }
        Update: {
          chunk_index?: number
          claimed_at?: string | null
          content?: string
          document_id?: string
          embedding?: string | null
          id?: string
          page?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          category: string
          created_at: string
          error: string | null
          extracted: boolean
          id: string
          page_count: number | null
          progress: number
          status: string
          storage_path: string
          system: string | null
          title: string
          user_id: string
          visibility: string
        }
        Insert: {
          category?: string
          created_at?: string
          error?: string | null
          extracted?: boolean
          id?: string
          page_count?: number | null
          progress?: number
          status?: string
          storage_path: string
          system?: string | null
          title: string
          user_id: string
          visibility?: string
        }
        Update: {
          category?: string
          created_at?: string
          error?: string | null
          extracted?: boolean
          id?: string
          page_count?: number | null
          progress?: number
          status?: string
          storage_path?: string
          system?: string | null
          title?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          sources: Json | null
          thread_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          sources?: Json | null
          thread_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          sources?: Json | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          hide_players: boolean
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          invite_code: string | null
          name: string
          owner_id: string
          system: string
          updated_at: string
        }
        Insert: {
          hide_players?: boolean
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          invite_code?: string | null
          name: string
          owner_id?: string
          system?: string
          updated_at?: string
        }
        Update: {
          hide_players?: boolean
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          invite_code?: string | null
          name?: string
          owner_id?: string
          system?: string
          updated_at?: string
        }
        Relationships: []
      }
      campaign_members: {
        Row: {
          campaign_id: string
          character_id: string | null
          display_name: string | null
          joined_at: string
          role: string
          user_id: string
        }
        Insert: {
          campaign_id: string
          character_id?: string | null
          display_name?: string | null
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          character_id?: string | null
          display_name?: string | null
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      campaign_invites: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          invited_by: string
          responded_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          invited_by: string
          responded_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          invited_by?: string
          responded_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      campaign_boards: {
        Row: {
          campaign_id: string
          created_at: string
          data: Json
          id: string
          name: string
          shared: boolean
          updated_at: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          data?: Json
          id?: string
          name?: string
          shared?: boolean
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          data?: Json
          id?: string
          name?: string
          shared?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      campaign_notes: {
        Row: {
          campaign_id: string
          content: string
          created_at: string
          id: string
          shared: boolean
          title: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          content?: string
          created_at?: string
          id?: string
          shared?: boolean
          title?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          content?: string
          created_at?: string
          id?: string
          shared?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      campaign_rolls: {
        Row: {
          campaign_id: string
          character_id: string | null
          character_name: string | null
          created_at: string
          crit: boolean
          detail: string | null
          id: string
          title: string
          total: number | null
          user_id: string
        }
        Insert: {
          campaign_id: string
          character_id?: string | null
          character_name?: string | null
          created_at?: string
          crit?: boolean
          detail?: string | null
          id?: string
          title: string
          total?: number | null
          user_id?: string
        }
        Update: {
          campaign_id?: string
          character_id?: string | null
          character_name?: string | null
          created_at?: string
          crit?: boolean
          detail?: string | null
          id?: string
          title?: string
          total?: number | null
          user_id?: string
        }
        Relationships: []
      }
      campaign_shield: {
        Row: {
          campaign_id: string
          data: Json
          updated_at: string
        }
        Insert: {
          campaign_id: string
          data?: Json
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          data?: Json
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          player_code: string | null
          bio: string | null
          avatar_url: string | null
          banner_url: string | null
          theme: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          player_code?: string | null
          bio?: string | null
          avatar_url?: string | null
          banner_url?: string | null
          theme?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          player_code?: string | null
          bio?: string | null
          avatar_url?: string | null
          banner_url?: string | null
          theme?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      thread_folders: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      threads: {
        Row: {
          archived: boolean
          created_at: string
          favorite: boolean
          folder_id: string | null
          id: string
          pinned: boolean
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          archived?: boolean
          created_at?: string
          favorite?: boolean
          folder_id?: string | null
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          favorite?: boolean
          folder_id?: string | null
          id?: string
          pinned?: boolean
          title?: string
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
      join_campaign: {
        Args: { _code: string }
        Returns: string
      }
      invite_player: {
        Args: { _campaign: string; _player_code: string }
        Returns: string
      }
      campaign_character_access: {
        Args: { _character: string; _uid: string; _edit: boolean }
        Returns: boolean
      }
      my_invites: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; campaign_id: string; campaign_name: string; cover_url: string | null; system: string; invited_by_name: string | null; created_at: string }[]
      }
      respond_invite: {
        Args: { _invite: string; _accept: boolean }
        Returns: string
      }
      campaign_pending_invites: {
        Args: { _campaign: string }
        Returns: { id: string; user_name: string | null; created_at: string }[]
      }
      my_player_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      search_chunks_text: {
        Args: { q: string; p_user_id: string; match_count: number }
        Returns: { document_id: string; title: string; page: number | null; content: string; rank: number }[]
      }
      can_view_combat: {
        Args: { _combat: string; _uid: string }
        Returns: boolean
      }
      claim_pending_chunks: {
        Args: { n: number }
        Returns: {
          content: string
          document_id: string
          id: string
        }[]
      }
      match_chunks: {
        Args: {
          match_count: number
          p_user_id: string
          query_embedding: string
        }
        Returns: {
          content: string
          document_id: string
          page: number
          similarity: number
          title: string
        }[]
      }
      refresh_document_progress: {
        Args: { doc_ids: string[] }
        Returns: undefined
      }
      release_chunks: { Args: { ids: string[] }; Returns: undefined }
      set_chunk_embeddings: {
        Args: { embs: string[]; ids: string[] }
        Returns: undefined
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
    Enums: {},
  },
} as const
