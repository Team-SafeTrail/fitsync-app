import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({
  getLastObservedServerVietnamDate: () => "2026-12-01",
}));

import { loadTraineeChatMessages, sendTraineeChatMessage } from "./chat-api";
import type { FitSyncSupabaseClient } from "../../lib/supabase";

const TRAINEE_ID = "aa000000-0000-4000-8000-000000000001";
const PT_ID = "bb000000-0000-4000-8000-000000000002";
const LEARNER_ID = "cc000000-0000-4000-8000-000000000003";
const NONCE = "dd000000-0000-4000-8000-000000000004";

describe("loadTraineeChatMessages", () => {
  it("loads messages chronologically and emits olderCursor when more than 50 rows exist", async () => {
    const descendingRows = Array.from({ length: 51 }, (_, idx) => ({
      id: `ee000000-0000-4000-8000-${String(100 - idx).padStart(12, "0")}`,
      sender_id: idx % 2 === 0 ? PT_ID : LEARNER_ID,
      body: `Message ${51 - idx}`,
      created_at: `2026-12-01T10:${String(59 - idx).padStart(2, "0")}:00.000000+00:00`,
    }));

    const chain = {
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: descendingRows, error: null }),
    };

    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => chain) })),
    } as unknown as FitSyncSupabaseClient;

    const result = await loadTraineeChatMessages(client, {
      traineeId: TRAINEE_ID,
      ptId: PT_ID,
      learnerId: LEARNER_ID,
    });

    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.messages).toHaveLength(50);
      expect(result.messages[0]?.body).toBe("Message 2");
      expect(result.messages[49]?.body).toBe("Message 51");
      expect(result.hasOlder).toBe(true);
      expect(result.olderCursor).toContain("~ee000000-0000-4000-8000-000000000051");
    }
  });
});

describe("sendTraineeChatMessage", () => {
  it("binds sender_id and participant IDs from active trainee context", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const client = {
      from: vi.fn(() => ({ insert })),
    } as unknown as FitSyncSupabaseClient;

    const res = await sendTraineeChatMessage(client, {
      traineeId: TRAINEE_ID,
      ptId: PT_ID,
      learnerId: LEARNER_ID,
      senderId: LEARNER_ID,
      rawBody: "  Chào PT  ",
      clientMessageId: NONCE,
    });

    expect(res).toEqual({ kind: "sent", nonce: NONCE });
    expect(insert).toHaveBeenCalledWith({
      trainee_id: TRAINEE_ID,
      pt_id: PT_ID,
      learner_id: LEARNER_ID,
      sender_id: LEARNER_ID,
      client_message_id: NONCE,
      body: "Chào PT",
    });
  });

  it("treats 23505 retry with matching thread & body as sent, and rejects mismatched body", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          trainee_id: TRAINEE_ID,
          pt_id: PT_ID,
          learner_id: LEARNER_ID,
          body: "Chào PT",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          trainee_id: TRAINEE_ID,
          pt_id: PT_ID,
          learner_id: LEARNER_ID,
          body: "Tin cũ khác",
        },
        error: null,
      });

    const chain = {
      eq: vi.fn().mockReturnThis(),
      maybeSingle,
    };
    const client = {
      from: vi.fn(() => ({
        insert: vi.fn().mockResolvedValue({ error: { code: "23505" } }),
        select: vi.fn(() => chain),
      })),
    } as unknown as FitSyncSupabaseClient;

    const retryOk = await sendTraineeChatMessage(client, {
      traineeId: TRAINEE_ID,
      ptId: PT_ID,
      learnerId: LEARNER_ID,
      senderId: LEARNER_ID,
      rawBody: "Chào PT",
      clientMessageId: NONCE,
    });
    expect(retryOk).toEqual({ kind: "sent", nonce: NONCE });

    const conflict = await sendTraineeChatMessage(client, {
      traineeId: TRAINEE_ID,
      ptId: PT_ID,
      learnerId: LEARNER_ID,
      senderId: LEARNER_ID,
      rawBody: "Chào PT",
      clientMessageId: NONCE,
    });
    expect(conflict.kind).toBe("conflict");
  });
});
