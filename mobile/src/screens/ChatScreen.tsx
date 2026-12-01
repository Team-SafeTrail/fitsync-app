import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ArrowLeftIcon, MessageCircleIcon, RefreshIcon, SendIcon } from "../components/Icons";
import { InlineBanner } from "../components/InlineBanner";
import { PrimaryButton } from "../components/PrimaryButton";
import {
  loadTraineeChatMessages,
  sendTraineeChatMessage,
  type ChatMessageItem,
} from "../features/chat/chat-api";
import {
  createMessageNonce,
  MAX_CHAT_MESSAGE_LENGTH,
} from "../features/chat/chat-validation";
import { getSupabaseClient } from "../lib/supabase";
import { formatVietnamTimestamp } from "../lib/vietnam-date";
import { colors, fonts, radius, spacing, touchTarget } from "../theme/tokens";

type ChatScreenProps = {
  traineeId: string;
  ptId: string;
  learnerId: string;
  coachName: string | null;
  onBack: () => void;
  onSessionExpired: (message: string) => void;
  onAccessDenied: (message: string) => void;
};

type LoadCycle = {
  issued: number;
  applied: number;
};

export function ChatScreen({
  traineeId,
  ptId,
  learnerId,
  coachName,
  onBack,
  onSessionExpired,
  onAccessDenied,
}: ChatScreenProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const screenScopeRef = useRef<object | null>(null);
  const beforeCursorRef = useRef<string | null>(null);
  const loadCycleRef = useRef<LoadCycle>({ issued: 0, applied: 0 });
  const sendingRef = useRef(false);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [beforeCursor, setBeforeCursor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [nonce, setNonce] = useState(() => createMessageNonce());
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [hasConflict, setHasConflict] = useState(false);

  useLayoutEffect(() => {
    screenScopeRef.current = {};
    return () => {
      screenScopeRef.current = null;
    };
  }, []);

  const fetchMessages = useCallback(
    async (cursorValue: string | null, isPullRefresh = false, silent = false) => {
      const scope = screenScopeRef.current;
      if (!scope || cursorValue !== beforeCursorRef.current) return;

      // A foreground load retires earlier reads. Polls within its cycle may
      // publish in sequence even when a newer poll has yet to finish.
      if (!silent) {
        loadCycleRef.current = { issued: 0, applied: 0 };
        setLoading(!isPullRefresh);
        setRefreshing(isPullRefresh);
        setLoadError(null);
      }
      const cycle = loadCycleRef.current;
      const order = ++cycle.issued;
      const isCurrent = () => scope === screenScopeRef.current && cycle === loadCycleRef.current;

      try {
        const result = await loadTraineeChatMessages(getSupabaseClient(), {
          traineeId,
          ptId,
          learnerId,
          beforeCursor: cursorValue,
        });

        if (!isCurrent() || order <= cycle.applied) return;

        if (result.kind === "session_expired") {
          if (order === cycle.issued) {
            onSessionExpired("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
          }
          return;
        }

        if (silent && cycle.applied === 0) {
          // Polling can recover a latest-page load even if its first read stalls.
          setLoading(false);
          setRefreshing(false);
        }
        cycle.applied = order;
        setMessages(result.messages);
        setHasOlder(result.hasOlder);
        setOlderCursor(result.olderCursor);
        setLoadError(null);
      } catch (err) {
        if (isCurrent() && !silent && order > cycle.applied) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Chưa tải được cuộc trò chuyện. Hãy thử lại.",
          );
        }
      } finally {
        if (isCurrent() && !silent) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [learnerId, onSessionExpired, ptId, traineeId],
  );

  useEffect(() => {
    void fetchMessages(beforeCursorRef.current);
  }, [fetchMessages]);

  const selectPage = (cursor: string | null) => {
    beforeCursorRef.current = cursor;
    setBeforeCursor(cursor);
    return fetchMessages(cursor);
  };

  const scrollToLatest = useCallback(() => {
    if (beforeCursorRef.current === null) {
      scrollRef.current?.scrollToEnd({ animated: false });
    }
  }, []);
  const newestMessageId = messages.at(-1)?.id;

  useEffect(() => {
    scrollToLatest();
  }, [newestMessageId, scrollToLatest]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  useEffect(() => {
    if (beforeCursor !== null) return;

    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        void fetchMessages(null, false, true);
      }
    }, 5000);

    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void fetchMessages(null, false, true);
      }
    });

    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [beforeCursor, fetchMessages]);

  async function handleSend() {
    const scope = screenScopeRef.current;
    if (!scope || sendingRef.current) return;
    sendingRef.current = true;
    setSendError(null);
    setHasConflict(false);
    setSending(true);

    try {
      const result = await sendTraineeChatMessage(getSupabaseClient(), {
        traineeId,
        ptId,
        learnerId,
        senderId: learnerId,
        rawBody: draft,
        clientMessageId: nonce,
      });

      if (screenScopeRef.current !== scope) return;

      if (result.kind === "session_expired") {
        onSessionExpired("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        return;
      }

      if (result.kind === "access_denied") {
        onAccessDenied(result.message);
        return;
      }

      if (result.kind === "conflict") {
        setHasConflict(true);
        setSendError(result.message);
        return;
      }

      if (result.kind === "error") {
        setSendError(result.message);
        return;
      }

      setDraft("");
      setNonce(createMessageNonce());
      void selectPage(null);
    } catch {
      if (screenScopeRef.current !== scope) return;
      setSendError(
        "Kết nối bị gián đoạn. Tin đang soạn vẫn ở đây; thử gửi lại khi mạng ổn định.",
      );
    } finally {
      if (screenScopeRef.current === scope) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  }

  const canSend = !sending && /[^\s\u200B-\u200D\uFEFF]/u.test(draft.trim());

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top, spacing.md) + spacing.xs },
        ]}
      >
        <Pressable
          onPress={onBack}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel="Quay lại trang Hôm nay"
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
            sending && styles.disabled,
          ]}
        >
          <ArrowLeftIcon size={20} color={colors.forest} />
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Trao đổi với PT
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {coachName ?? "PT phụ trách"}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => {
            void fetchMessages(beforeCursorRef.current, true);
          }}
          disabled={loading || refreshing}
          accessibilityRole="button"
          accessibilityLabel="Cập nhật cuộc trò chuyện"
          style={({ pressed }) => [
            styles.refreshButton,
            pressed && styles.pressed,
          ]}
        >
          <RefreshIcon size={18} color={colors.forest} />
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.threadScroll}
        contentContainerStyle={styles.threadContent}
        keyboardShouldPersistTaps="handled"
        onLayout={scrollToLatest}
        onContentSizeChange={scrollToLatest}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void fetchMessages(beforeCursorRef.current, true);
            }}
            tintColor={colors.jade}
            colors={[colors.jade]}
          />
        }
      >
        <View style={styles.container}>
          {(beforeCursor !== null || (hasOlder && olderCursor)) && (
            <View style={styles.paginationRow}>
              {hasOlder && olderCursor ? (
                <Pressable
                  onPress={() => {
                    void selectPage(olderCursor);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.paginationPill,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.paginationPillText}>Xem tin nhắn cũ hơn</Text>
                </Pressable>
              ) : null}
              {beforeCursor !== null ? (
                <Pressable
                  onPress={() => {
                    void selectPage(null);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.paginationPill,
                    styles.paginationPillBrand,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.paginationPillText, styles.paginationPillBrandText]}>
                    Về tin nhắn mới nhất
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          {loadError ? (
            <InlineBanner tone="error" title="Chưa tải được tin nhắn" message={loadError} />
          ) : null}

          {loading && messages.length === 0 ? (
            <View style={styles.emptySurface}>
              <ActivityIndicator size="small" color={colors.jade} />
              <Text style={styles.emptyText}>Đang tải cuộc trò chuyện...</Text>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.emptySurface}>
              <MessageCircleIcon size={24} color={colors.jade} />
              <Text style={styles.emptyTitle}>Chưa có tin nhắn nào</Text>
              <Text style={styles.emptyText}>
                Bắt đầu trao đổi trực tiếp với PT về buổi tập, dinh dưỡng hoặc lịch hẹn của bạn.
              </Text>
            </View>
          ) : (
            <View style={styles.messageList}>
              {messages.map((message) => {
                const isOwn = message.sender_id === learnerId;
                return (
                  <View
                    key={message.id}
                    style={[
                      styles.bubble,
                      isOwn ? styles.bubbleOwn : styles.bubblePeer,
                    ]}
                  >
                    <Text
                      style={[
                        styles.senderLabel,
                        isOwn ? styles.senderLabelOwn : styles.senderLabelPeer,
                      ]}
                    >
                      {isOwn ? "Bạn" : coachName ?? "PT của bạn"}
                    </Text>
                    <Text
                      style={[
                        styles.messageBody,
                        isOwn ? styles.messageBodyOwn : styles.messageBodyPeer,
                      ]}
                    >
                      {message.body}
                    </Text>
                    <Text
                      style={[
                        styles.timestamp,
                        isOwn ? styles.timestampOwn : styles.timestampPeer,
                      ]}
                    >
                      {formatVietnamTimestamp(message.created_at)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <View
        style={[
          styles.composerWrap,
          { paddingBottom: Math.max(insets.bottom, spacing.md) },
        ]}
      >
        <View style={styles.container}>
          {sendError ? (
            <View style={styles.errorWrap}>
              <InlineBanner tone="error" title="Chưa gửi được tin nhắn" message={sendError} />
              {hasConflict ? (
                <PrimaryButton
                  label="Bắt đầu lượt gửi mới"
                  variant="secondary"
                  onPress={() => {
                    setNonce(createMessageNonce());
                    setHasConflict(false);
                    setSendError(null);
                  }}
                />
              ) : null}
            </View>
          ) : null}

          <View style={styles.composerRow}>
            <TextInput
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                if (sendError) setSendError(null);
              }}
              editable={!sending}
              multiline
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              placeholder="Nhập tin nhắn gửi PT..."
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Tin nhắn gửi PT"
              style={styles.input}
            />
            <Pressable
              onPress={() => {
                void handleSend();
              }}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="Gửi tin nhắn"
              accessibilityState={{ disabled: !canSend, busy: sending }}
              style={({ pressed }) => [
                styles.sendButton,
                !canSend && styles.sendButtonDisabled,
                pressed && canSend && styles.pressed,
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.onBrand} />
              ) : (
                <SendIcon size={18} color={colors.onBrand} />
              )}
            </Pressable>
          </View>

          {draft.length > 3500 ? (
            <Text style={styles.charCount}>
              {draft.length} / {MAX_CHAT_MESSAGE_LENGTH} ký tự
            </Text>
          ) : null}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topBar: {
    backgroundColor: colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  backButton: {
    flex: 1,
    minHeight: touchTarget.minSize,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.forest,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  refreshButton: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.55,
  },
  threadScroll: {
    flex: 1,
  },
  threadContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    flexGrow: 1,
  },
  container: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    gap: spacing.md,
  },
  paginationRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  paginationPill: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: "center",
  },
  paginationPillText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.forest,
  },
  paginationPillBrand: {
    borderColor: colors.jade,
    backgroundColor: colors.surfaceElevated,
  },
  paginationPillBrandText: {
    color: colors.jade,
  },
  emptySurface: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.base,
  },
  emptyTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.forest,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: "center",
  },
  messageList: {
    gap: spacing.md,
  },
  bubble: {
    maxWidth: "85%",
    borderRadius: radius.lg,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  bubbleOwn: {
    alignSelf: "flex-end",
    backgroundColor: colors.forest,
    borderBottomRightRadius: 4,
  },
  bubblePeer: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  senderLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  senderLabelOwn: {
    color: colors.surfaceMuted,
  },
  senderLabelPeer: {
    color: colors.jade,
  },
  messageBody: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  messageBodyOwn: {
    color: colors.onBrand,
  },
  messageBodyPeer: {
    color: colors.forest,
  },
  timestamp: {
    fontFamily: fonts.regular,
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  timestampOwn: {
    color: colors.surfaceMuted,
    opacity: 0.85,
  },
  timestampPeer: {
    color: colors.textMuted,
  },
  composerWrap: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  errorWrap: {
    gap: spacing.sm,
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    minHeight: touchTarget.minSize,
    maxHeight: 120,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.canvas,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.forest,
  },
  sendButton: {
    width: touchTarget.minSize,
    height: touchTarget.minSize,
    borderRadius: radius.pill,
    backgroundColor: colors.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  charCount: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
});
