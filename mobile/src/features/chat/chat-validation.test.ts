import { describe, expect, it } from "vitest";

import {
  createMessageNonce,
  MAX_CHAT_MESSAGE_LENGTH,
  makeChatCursor,
  parseChatCursor,
  validateChatDraft,
} from "./chat-validation";

const VALID_UUID = "aa000000-0000-4000-8000-000000000001";

describe("mobile chat validation and keyset cursor", () => {
  it("generates a valid UUID v4 nonce", () => {
    const nonce = createMessageNonce();
    expect(nonce).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("rejects empty, invisible-only, NUL-byte, overlong messages, and bad nonces", () => {
    expect(validateChatDraft("   ", VALID_UUID).ok).toBe(false);
    expect(validateChatDraft("\u200B\uFEFF", VALID_UUID).ok).toBe(false);
    expect(validateChatDraft("hi\u0000there", VALID_UUID).ok).toBe(false);
    expect(
      validateChatDraft("a".repeat(MAX_CHAT_MESSAGE_LENGTH + 1), VALID_UUID).ok,
    ).toBe(false);
    expect(validateChatDraft("Xin chào PT", "not-a-uuid").ok).toBe(false);
  });

  it("accepts and trims valid Vietnamese messages up to 4000 characters", () => {
    const valid = validateChatDraft("  Hôm nay em tập chân 45 phút  ", VALID_UUID);
    expect(valid).toEqual({
      ok: true,
      body: "Hôm nay em tập chân 45 phút",
      nonce: VALID_UUID,
    });
  });

  it("preserves microsecond timestamps in canonical keyset cursors", () => {
    const token = makeChatCursor("2026-12-01T08:15:30.123456+00:00", VALID_UUID);
    expect(token).toBe(`2026-12-01T08:15:30.123456Z~${VALID_UUID}`);
    expect(parseChatCursor(token)).toEqual({
      time: "2026-12-01T08:15:30.123456Z",
      id: VALID_UUID,
    });
    expect(parseChatCursor("invalid~token")).toBeNull();
  });
});
