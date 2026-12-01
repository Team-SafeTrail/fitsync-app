export const MAX_CHAT_MESSAGE_LENGTH = 4000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CURSOR_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

export function isChatUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function formatUuidV4(bytes: Uint8Array): string {
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createMessageNonce(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
    return formatUuidV4(bytes);
  }

  // Fallback for Hermes builds without globalThis.crypto (client_message_id is an idempotency key, not a secret).
  const now = Date.now();
  const hiRes =
    typeof globalThis.performance?.now === "function"
      ? Math.floor(globalThis.performance.now() * 1000)
      : 0;
  for (let i = 0; i < 16; i += 1) {
    const entropy = Math.floor(Math.random() * 256);
    const timeByte = ((now + hiRes) >> ((i % 4) * 8)) & 0xff;
    bytes[i] = entropy ^ timeByte;
  }
  return formatUuidV4(bytes);
}

export type ChatDraftValidation =
  | { ok: true; body: string; nonce: string }
  | { ok: false; error: string };

export function validateChatDraft(
  rawBody: string,
  clientMessageId: string,
): ChatDraftValidation {
  if (!isChatUuid(clientMessageId)) {
    return {
      ok: false,
      error: "Không xác định được lượt gửi. Hãy làm mới cuộc trò chuyện rồi thử lại.",
    };
  }

  const body = rawBody.trim();
  if (
    !body ||
    body.includes("\u0000") ||
    !/[^\s\u200B-\u200D\uFEFF]/u.test(body) ||
    body.length > MAX_CHAT_MESSAGE_LENGTH
  ) {
    return {
      ok: false,
      error: "Nhập tin nhắn từ 1 đến 4.000 ký tự.",
    };
  }

  return { ok: true, body, nonce: clientMessageId };
}

export type ChatCursor = {
  time: string;
  id: string;
};

// Keep canonical timestamp~UUID format so PostgREST keyset filters never break on microseconds.
export function parseChatCursor(raw: unknown): ChatCursor | null {
  if (typeof raw !== "string") return null;
  const parts = raw.split("~");
  if (parts.length !== 2) return null;
  const [time, id] = parts;
  if (!time || !isChatUuid(id) || !CURSOR_TIME_PATTERN.test(time)) return null;
  const parsed = new Date(time);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 19) !== time.slice(0, 19)
  ) {
    return null;
  }
  return { time, id };
}

export function makeChatCursor(time: string, id: string): string | null {
  const token = `${time.replace(/\+00:00$/, "Z")}~${id}`;
  return parseChatCursor(token) ? token : null;
}
