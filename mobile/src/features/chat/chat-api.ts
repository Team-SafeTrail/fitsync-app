import type { FitSyncSupabaseClient } from "../../lib/supabase";
import type { CoachingMessageRow } from "../../types/database";
import { isSessionExpiredError } from "../trainee/trainee-api";
import {
  makeChatCursor,
  parseChatCursor,
  validateChatDraft,
} from "./chat-validation";

export type ChatMessageItem = Pick<
  CoachingMessageRow,
  "id" | "sender_id" | "body" | "created_at"
>;

export type LoadChatMessagesResult =
  | {
      kind: "ok";
      messages: ChatMessageItem[];
      hasOlder: boolean;
      olderCursor: string | null;
    }
  | { kind: "session_expired" };

export type SendChatMessageResult =
  | { kind: "sent"; nonce: string }
  | { kind: "conflict"; message: string }
  | { kind: "access_denied"; message: string }
  | { kind: "session_expired" }
  | { kind: "error"; message: string };

const PAGE_LIMIT = 50;

export async function loadTraineeChatMessages(
  client: FitSyncSupabaseClient,
  params: {
    traineeId: string;
    ptId: string;
    learnerId: string;
    beforeCursor?: string | null;
  },
): Promise<LoadChatMessagesResult> {
  const parsedCursor = params.beforeCursor
    ? parseChatCursor(params.beforeCursor)
    : null;
  if (params.beforeCursor && !parsedCursor) {
    throw new Error("Không thể đọc mốc tin nhắn cũ hơn.");
  }

  let query = client
    .from("coaching_messages")
    .select("id, sender_id, body, created_at")
    .eq("trainee_id", params.traineeId)
    .eq("pt_id", params.ptId)
    .eq("learner_id", params.learnerId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_LIMIT + 1);

  if (parsedCursor) {
    query = query.or(
      `created_at.lt.${parsedCursor.time},and(created_at.eq.${parsedCursor.time},id.lt.${parsedCursor.id})`,
    );
  }

  const { data, error } = await query;

  if (error) {
    if (isSessionExpiredError(error)) {
      return { kind: "session_expired" };
    }
    throw new Error(
      "Chưa tải được cuộc trò chuyện. Kiểm tra kết nối tới máy chủ local rồi thử lại.",
    );
  }

  const rows = (data ?? []) as ChatMessageItem[];
  const hasOlder = rows.length > PAGE_LIMIT;
  const chronological = rows.slice(0, PAGE_LIMIT).reverse();
  const oldest = chronological[0];
  const olderCursor =
    hasOlder && oldest ? makeChatCursor(oldest.created_at, oldest.id) : null;

  return {
    kind: "ok",
    messages: chronological,
    hasOlder,
    olderCursor,
  };
}

export async function sendTraineeChatMessage(
  client: FitSyncSupabaseClient,
  params: {
    traineeId: string;
    ptId: string;
    learnerId: string;
    senderId: string;
    rawBody: string;
    clientMessageId: string;
  },
): Promise<SendChatMessageResult> {
  const validation = validateChatDraft(params.rawBody, params.clientMessageId);
  if (!validation.ok) {
    return { kind: "error", message: validation.error };
  }

  const { error } = await client.from("coaching_messages").insert({
    trainee_id: params.traineeId,
    pt_id: params.ptId,
    learner_id: params.learnerId,
    sender_id: params.senderId,
    client_message_id: validation.nonce,
    body: validation.body,
  });

  if (!error) {
    return { kind: "sent", nonce: validation.nonce };
  }

  if (isSessionExpiredError(error)) {
    return { kind: "session_expired" };
  }

  if (error.code === "23505") {
    // Same client_message_id retry: confirm it committed for the identical thread and body.
    const { data: existing, error: lookupError } = await client
      .from("coaching_messages")
      .select("trainee_id, pt_id, learner_id, body")
      .eq("sender_id", params.senderId)
      .eq("client_message_id", validation.nonce)
      .maybeSingle();

    if (lookupError) {
      if (isSessionExpiredError(lookupError)) {
        return { kind: "session_expired" };
      }
      return {
        kind: "error",
        message: "Chưa xác nhận được lần gửi trước. Tin nhắn vẫn được giữ; thử gửi lại.",
      };
    }

    if (
      existing &&
      existing.trainee_id === params.traineeId &&
      existing.pt_id === params.ptId &&
      existing.learner_id === params.learnerId &&
      existing.body === validation.body
    ) {
      return { kind: "sent", nonce: validation.nonce };
    }

    return {
      kind: "conflict",
      message:
        "Lượt gửi này đã được dùng cho một tin khác. Kiểm tra lịch sử trước khi bắt đầu lượt gửi mới.",
    };
  }

  if (error.code === "42501") {
    return {
      kind: "access_denied",
      message:
        "Hồ sơ học viên không còn hoạt động hoặc chưa liên kết với PT phụ trách.",
    };
  }

  return {
    kind: "error",
    message: "Chưa xác nhận gửi được. Nội dung vẫn giữ ở đây; bạn có thể thử lại.",
  };
}
