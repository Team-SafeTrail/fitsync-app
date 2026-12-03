// Scoped Supabase public schema types aligned with PR #48 backend revision 4257334
// Source of truth: apps/web/src/types/database.ts (14 migrations through 20261117150000).

export type UserRole = "pt" | "trainee" | "admin";
export type TraineeStatus = "active" | "warning" | "inactive" | "archived";
export type FitnessGoal = "fat_loss" | "muscle_gain" | "recomp";
export type InBodySource = "manual" | "ocr";

export type ProfileRow = {
  id: string;
  role: UserRole;
  display_name: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
};

export type TraineeProfileRow = {
  id: string;
  profile_id: string | null;
  assigned_pt_id: string;
  display_name: string;
  phone: string | null;
  primary_goal: FitnessGoal;
  status: TraineeStatus;
  total_sessions: number;
  remaining_sessions: number;
  last_checkin_date: string | null;
  engagement_started_on: string | null;
  archived_at: string | null;
  roster_version: number;
  session_version: number;
  created_at: string;
  updated_at: string;
};

export type CheckinRow = {
  id: string;
  trainee_id: string;
  local_checkin_date: string;
  note: string | null;
  submitted_at: string;
  created_at: string;
};

export type SubmitDailyCheckinResultRow = {
  checkin_id: string;
  outcome: string;
  local_checkin_date: string;
};

export type AssignedCoachIdentityRow = {
  id: string;
  display_name: string;
};

export type CoachingMessageRow = {
  id: string;
  trainee_id: string;
  pt_id: string;
  learner_id: string;
  sender_id: string;
  client_message_id: string;
  body: string;
  created_at: string;
};

export type InBodyRecordRow = {
  id: string;
  trainee_id: string;
  pt_id: string;
  weight_kg: number;
  skeletal_muscle_mass_kg: number;
  body_fat_mass_kg: number;
  percent_body_fat: number;
  total_body_water_liters: number | null;
  target_calories: number | null;
  target_protein_grams: number | null;
  target_carb_grams: number | null;
  target_fat_grams: number | null;
  source: InBodySource;
  is_manually_edited: boolean;
  verified_by: string;
  recorded_at: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & { id: string; display_name: string };
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      trainee_profiles: {
        Row: TraineeProfileRow;
        Insert: Partial<TraineeProfileRow> & { assigned_pt_id: string; display_name: string };
        Update: Partial<TraineeProfileRow>;
        Relationships: [];
      };
      checkins: {
        Row: CheckinRow;
        Insert: Partial<CheckinRow> & { trainee_id: string; local_checkin_date: string };
        Update: Partial<CheckinRow>;
        Relationships: [];
      };
      coaching_messages: {
        Row: CoachingMessageRow;
        Insert: Omit<CoachingMessageRow, "id" | "created_at">;
        Update: Partial<CoachingMessageRow>;
        Relationships: [];
      };
      inbody_records: {
        Row: InBodyRecordRow;
        Insert: Partial<InBodyRecordRow>;
        Update: Partial<InBodyRecordRow>;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      application_local_date: {
        Args: { at_time: string };
        Returns: string;
      };
      application_timezone: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      get_assigned_coach_identity: {
        Args: Record<PropertyKey, never>;
        Returns: AssignedCoachIdentityRow[];
      };
      submit_daily_checkin: {
        Args: {
          checkin_note: string;
          meal_photo_mime_type?: string;
          meal_photo_path?: string;
          meal_photo_size_bytes?: number;
        };
        Returns: SubmitDailyCheckinResultRow[];
      };
    };
    Enums: {
      fitness_goal: FitnessGoal;
      inbody_source: InBodySource;
      trainee_status: TraineeStatus;
      user_role: UserRole;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
