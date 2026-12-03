import type { FitSyncSupabaseClient } from "../../lib/supabase";
import type { InBodyRecordRow, InBodySource } from "../../types/database";
import { isSessionExpiredError } from "../trainee/trainee-api";

export const VERIFIED_MEASUREMENT_COLUMNS =
  "id, recorded_at, source, weight_kg, skeletal_muscle_mass_kg, body_fat_mass_kg, percent_body_fat, total_body_water_liters, target_calories, target_protein_grams, target_carb_grams, target_fat_grams" as const;

const HISTORY_LIMIT = 50;

type SelectedMeasurementRow = Pick<
  InBodyRecordRow,
  | "id"
  | "recorded_at"
  | "source"
  | "weight_kg"
  | "skeletal_muscle_mass_kg"
  | "body_fat_mass_kg"
  | "percent_body_fat"
  | "total_body_water_liters"
  | "target_calories"
  | "target_protein_grams"
  | "target_carb_grams"
  | "target_fat_grams"
>;

export type VerifiedMeasurementRecord = {
  id: string;
  recordedAt: string;
  source: InBodySource;
  weightKg: number;
  skeletalMuscleMassKg: number;
  bodyFatMassKg: number;
  percentBodyFat: number;
  totalBodyWaterLiters: number | null;
  targetCalories: number | null;
  targetProteinGrams: number | null;
  targetCarbGrams: number | null;
  targetFatGrams: number | null;
};

export type LoadVerifiedMeasurementsResult =
  | {
      kind: "ok";
      records: VerifiedMeasurementRecord[];
    }
  | {
      kind: "session_expired";
    };

function toRequiredNumber(value: number | string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toOptionalNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toVerifiedMeasurementRecord(
  row: SelectedMeasurementRow,
): VerifiedMeasurementRecord {
  return {
    id: row.id,
    recordedAt: row.recorded_at,
    source: row.source === "ocr" ? "ocr" : "manual",
    weightKg: toRequiredNumber(row.weight_kg),
    skeletalMuscleMassKg: toRequiredNumber(row.skeletal_muscle_mass_kg),
    bodyFatMassKg: toRequiredNumber(row.body_fat_mass_kg),
    percentBodyFat: toRequiredNumber(row.percent_body_fat),
    totalBodyWaterLiters: toOptionalNumber(row.total_body_water_liters),
    targetCalories: toOptionalNumber(row.target_calories),
    targetProteinGrams: toOptionalNumber(row.target_protein_grams),
    targetCarbGrams: toOptionalNumber(row.target_carb_grams),
    targetFatGrams: toOptionalNumber(row.target_fat_grams),
  };
}

export function formatMeasurementValue(
  value: number | null,
  unit: string,
): string {
  if (value === null) return "Chưa đặt";
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

export function formatMeasurementSource(source: InBodySource): string {
  return source === "ocr" ? "OCR · PT đã kiểm tra" : "Nhập thủ công";
}

export async function loadTraineeVerifiedMeasurements(
  client: FitSyncSupabaseClient,
  params: {
    traineeId: string;
  },
): Promise<LoadVerifiedMeasurementsResult> {
  const { data, error } = await client
    .from("inbody_records")
    .select(VERIFIED_MEASUREMENT_COLUMNS)
    .eq("trainee_id", params.traineeId)
    .order("recorded_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY_LIMIT);

  if (error) {
    if (isSessionExpiredError(error)) {
      return { kind: "session_expired" };
    }
    throw new Error(
      "Chưa tải được lịch sử chỉ số đã xác minh. Kiểm tra kết nối tới máy chủ local rồi thử lại.",
    );
  }

  const rows = (data ?? []) as SelectedMeasurementRow[];
  return {
    kind: "ok",
    records: rows.map(toVerifiedMeasurementRecord),
  };
}
