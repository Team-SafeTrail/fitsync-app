import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({
  getLastObservedServerVietnamDate: () => "2026-12-03",
}));

import {
  VERIFIED_MEASUREMENT_COLUMNS,
  formatMeasurementSource,
  formatMeasurementValue,
  loadTraineeVerifiedMeasurements,
} from "./measurements-api";
import type { FitSyncSupabaseClient } from "../../lib/supabase";

const TRAINEE_ID = "aa000000-0000-4000-8000-000000000001";

function createMockClient(response: { data: unknown; error: unknown }) {
  const select = vi.fn();
  const chain = {
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    then: (resolve: (value: unknown) => void) => resolve(response),
  };
  select.mockReturnValue(chain);
  const from = vi.fn(() => ({ select }));
  return {
    client: { from } as unknown as FitSyncSupabaseClient,
    from,
    select,
    chain,
  };
}

describe("loadTraineeVerifiedMeasurements", () => {
  it("queries only authorized learner columns scoped by trainee_id and newest first", async () => {
    const { client, from, select, chain } = createMockClient({
      data: [
        {
          id: "rec-2",
          recorded_at: "2026-12-03T08:30:00+00:00",
          source: "ocr",
          weight_kg: "69.50",
          skeletal_muscle_mass_kg: 30.4,
          body_fat_mass_kg: 13.9,
          percent_body_fat: 20.0,
          total_body_water_liters: null,
          target_calories: 2100,
          target_protein_grams: 130,
          target_carb_grams: null,
          target_fat_grams: 60,
        },
        {
          id: "rec-1",
          recorded_at: "2026-11-25T08:00:00+00:00",
          source: "manual",
          weight_kg: 70,
          skeletal_muscle_mass_kg: 30,
          body_fat_mass_kg: 14,
          percent_body_fat: 20,
          total_body_water_liters: 40.2,
          target_calories: null,
          target_protein_grams: null,
          target_carb_grams: null,
          target_fat_grams: null,
        },
      ],
      error: null,
    });

    const result = await loadTraineeVerifiedMeasurements(client, {
      traineeId: TRAINEE_ID,
    });

    expect(from).toHaveBeenCalledWith("inbody_records");
    expect(select).toHaveBeenCalledWith(VERIFIED_MEASUREMENT_COLUMNS);
    expect(VERIFIED_MEASUREMENT_COLUMNS).not.toContain("pt_id");
    expect(VERIFIED_MEASUREMENT_COLUMNS).not.toContain("verified_by");
    expect(VERIFIED_MEASUREMENT_COLUMNS).not.toContain("is_manually_edited");
    expect(chain.eq).toHaveBeenCalledWith("trainee_id", TRAINEE_ID);
    expect(chain.order).toHaveBeenNthCalledWith(1, "recorded_at", {
      ascending: false,
    });
    expect(chain.order).toHaveBeenNthCalledWith(2, "id", { ascending: false });
    expect(chain.limit).toHaveBeenCalledWith(50);

    expect(result).toEqual({
      kind: "ok",
      records: [
        {
          id: "rec-2",
          recordedAt: "2026-12-03T08:30:00+00:00",
          source: "ocr",
          weightKg: 69.5,
          skeletalMuscleMassKg: 30.4,
          bodyFatMassKg: 13.9,
          percentBodyFat: 20,
          totalBodyWaterLiters: null,
          targetCalories: 2100,
          targetProteinGrams: 130,
          targetCarbGrams: null,
          targetFatGrams: 60,
        },
        {
          id: "rec-1",
          recordedAt: "2026-11-25T08:00:00+00:00",
          source: "manual",
          weightKg: 70,
          skeletalMuscleMassKg: 30,
          bodyFatMassKg: 14,
          percentBodyFat: 20,
          totalBodyWaterLiters: 40.2,
          targetCalories: null,
          targetProteinGrams: null,
          targetCarbGrams: null,
          targetFatGrams: null,
        },
      ],
    });
  });

  it("returns an empty record list when no verified measurements exist", async () => {
    const { client } = createMockClient({ data: [], error: null });
    const result = await loadTraineeVerifiedMeasurements(client, {
      traineeId: TRAINEE_ID,
    });
    expect(result).toEqual({ kind: "ok", records: [] });
  });

  it("returns session_expired when PostgREST reports an expired JWT", async () => {
    const { client } = createMockClient({
      data: null,
      error: { code: "PGRST301", message: "JWT expired", status: 401 },
    });
    const result = await loadTraineeVerifiedMeasurements(client, {
      traineeId: TRAINEE_ID,
    });
    expect(result).toEqual({ kind: "session_expired" });
  });

  it("throws a clear error message on non-auth query failures", async () => {
    const { client } = createMockClient({
      data: null,
      error: { code: "57014", message: "statement timeout" },
    });
    await expect(
      loadTraineeVerifiedMeasurements(client, { traineeId: TRAINEE_ID }),
    ).rejects.toThrow("Chưa tải được lịch sử chỉ số đã xác minh.");
  });
});

describe("measurement formatting helpers", () => {
  it("formats units and nullable fields consistently with web", () => {
    expect(formatMeasurementValue(70, "kg")).toBe("70 kg");
    expect(formatMeasurementValue(20.5, "%")).toBe("20.5%");
    expect(formatMeasurementValue(40.2, "L")).toBe("40.2 L");
    expect(formatMeasurementValue(2100, "kcal")).toBe("2100 kcal");
    expect(formatMeasurementValue(130, "g")).toBe("130 g");
    expect(formatMeasurementValue(null, "L")).toBe("Chưa đặt");
    expect(formatMeasurementSource("manual")).toBe("Nhập thủ công");
    expect(formatMeasurementSource("ocr")).toBe("OCR · PT đã kiểm tra");
  });
});
