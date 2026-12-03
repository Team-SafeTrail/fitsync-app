import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { BrandMark } from "./components/BrandMark";
import { InlineBanner } from "./components/InlineBanner";
import {
  loadTraineeToday,
  type TraineeTodayState,
} from "./features/trainee/trainee-api";
import {
  attachSupabaseAppStateRefresh,
  getSupabaseClient,
  getSupabaseConfigStatus,
} from "./lib/supabase";
import { ChatScreen } from "./screens/ChatScreen";
import { CheckinScreen } from "./screens/CheckinScreen";
import { MeasurementsScreen } from "./screens/MeasurementsScreen";
import { SignInScreen } from "./screens/SignInScreen";
import { TodayScreen, type TodayNotice } from "./screens/TodayScreen";
import { colors, fonts, radius, spacing } from "./theme/tokens";

void SplashScreen.preventAutoHideAsync();

type AppScreen = "signin" | "today" | "checkin" | "chat" | "measurements";
type SessionScope = { userId: string };
type LoadedTodayState = Exclude<TraineeTodayState, { kind: "session_expired" }>;

function ConfigBlockedView({ message }: { message: string }) {
  return (
    <SafeAreaView style={styles.centeredRoot}>
      <View style={styles.configCard}>
        <BrandMark size="md" />
        <Text style={styles.configTitle}>Chưa cấu hình đích Supabase local</Text>
        <InlineBanner tone="error" title="Cấu hình không hợp lệ" message={message} />
        <Text style={styles.configHelp}>
          Bản Android U-01 chỉ chạy ở chế độ debug qua USB adb reverse (127.0.0.1:54321) và
          không tự chuyển sang máy chủ từ xa.
        </Text>
      </View>
    </SafeAreaView>
  );
}

function AuthenticatedApp({ supabaseUrl }: { supabaseUrl: string }) {
  const [screen, setScreen] = useState<AppScreen>("signin");
  const [hydratingSession, setHydratingSession] = useState(true);
  const [signInNotice, setSignInNotice] = useState<string | null>(null);

  const [todayResult, setTodayResult] = useState<{
    scope: SessionScope;
    value: LoadedTodayState;
  } | null>(null);
  const [todayLoading, setTodayLoading] = useState(false);
  const [todayRefreshing, setTodayRefreshing] = useState(false);
  const [todayError, setTodayError] = useState<string | null>(null);
  const [todayNotice, setTodayNotice] = useState<TodayNotice | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionScope, setSessionScope] = useState<SessionScope | null>(null);
  const sessionRef = useRef<SessionScope | null>(null);
  const todayRequestRef = useRef<object | null>(null);
  const signingOutRef = useRef(false);
  const todayState = todayResult?.scope === sessionScope ? todayResult.value : null;

  const changeSession = useCallback((userId: string | null) => {
    if ((sessionRef.current?.userId ?? null) === userId) return;
    const nextScope = userId === null ? null : { userId };
    sessionRef.current = nextScope;
    todayRequestRef.current = null;
    setSessionScope(nextScope);
    setTodayResult(null);
    setTodayError(null);
    setTodayNotice(null);
    setTodayLoading(nextScope !== null);
    setTodayRefreshing(false);
    setScreen(nextScope ? "today" : "signin");
  }, []);

  const endSession = useCallback(async (message: string, localOnly: boolean) => {
    if (!sessionRef.current || signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    changeSession(null);
    setSignInNotice(message);

    try {
      const auth = getSupabaseClient().auth;
      if (localOnly) {
        await auth.signOut({ scope: "local" });
      } else {
        const { error } = await auth.signOut();
        if (error) await auth.signOut({ scope: "local" });
      }
    } catch {
      if (!localOnly) {
        await getSupabaseClient().auth.signOut({ scope: "local" }).catch(() => {});
      }
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }, [changeSession]);

  const refreshToday = useCallback(
    async (scope: SessionScope, isPullRefresh = false) => {
      if (scope !== sessionRef.current) return;
      const request = {};
      todayRequestRef.current = request;
      const isCurrent = () => scope === sessionRef.current && request === todayRequestRef.current;
      setTodayRefreshing(isPullRefresh);
      setTodayLoading(!isPullRefresh);
      setTodayError(null);

      try {
        const result = await loadTraineeToday(getSupabaseClient());
        if (!isCurrent()) return;
        if (result.kind === "session_expired") {
          await endSession("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", true);
          return;
        }
        if (result.kind !== "active" || result.profile.id === scope.userId) {
          setTodayResult({ scope, value: result });
        }
      } catch (err) {
        if (!isCurrent()) return;
        setTodayError(
          err instanceof Error
            ? err.message
            : "Không thể tải dữ liệu hôm nay. Kiểm tra kết nối tới Supabase local.",
        );
      } finally {
        if (isCurrent()) {
          todayRequestRef.current = null;
          setTodayLoading(false);
          setTodayRefreshing(false);
        }
      }
    },
    [endSession],
  );

  useEffect(() => {
    if (sessionScope) void refreshToday(sessionScope);
  }, [refreshToday, sessionScope]);

  useEffect(() => {
    const client = getSupabaseClient();
    const detachAppState = attachSupabaseAppStateRefresh(client);
    let active = true;
    let observedAuthEvent = false;

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      observedAuthEvent = true;
      if (!active || signingOutRef.current) return;
      if (!session && sessionRef.current) {
        setSignInNotice("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      } else if (session && sessionRef.current?.userId !== session.user.id) {
        setSignInNotice(null);
      }
      changeSession(session?.user.id ?? null);
    });

    const recoverInitialSession = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (!active || observedAuthEvent) return;
        if (error) throw error;
        changeSession(data.session?.user.id ?? null);
      } catch {
        if (active && !observedAuthEvent) {
          await client.auth.signOut({ scope: "local" }).catch(() => {});
        }
      } finally {
        if (active) setHydratingSession(false);
      }
    };
    void recoverInitialSession();

    return () => {
      active = false;
      todayRequestRef.current = null;
      subscription.unsubscribe();
      detachAppState();
    };
  }, [changeSession]);

  const returnToToday = (notice: TodayNotice) => {
    if (!sessionScope || sessionScope !== sessionRef.current) return;
    setTodayNotice(notice);
    setScreen("today");
    void refreshToday(sessionScope);
  };

  const handleSessionExpired = useCallback((message: string) => {
    if (sessionScope && sessionScope === sessionRef.current) void endSession(message, true);
  }, [endSession, sessionScope]);

  if (hydratingSession || signingOut) {
    return (
      <SafeAreaView style={styles.centeredRoot}>
        <BrandMark size="md" />
        <ActivityIndicator
          size="small"
          color={colors.jade}
          style={styles.bootSpinner}
        />
        <Text style={styles.bootText}>
          {signingOut ? "Đang đăng xuất..." : "Đang kiểm tra phiên đăng nhập..."}
        </Text>
      </SafeAreaView>
    );
  }

  if (screen === "signin") {
    return (
      <SignInScreen
        supabaseUrl={supabaseUrl}
        notice={signInNotice}
        onClearNotice={() => setSignInNotice(null)}
      />
    );
  }

  if (screen === "checkin" && todayState?.kind === "active") {
    return (
      <CheckinScreen
        traineeId={todayState.trainee.id}
        initialDate={todayState.todayVietnamDate}
        onBack={() => setScreen("today")}
        onCompleted={returnToToday}
        onSessionExpired={handleSessionExpired}
        onAccessDenied={(message) => {
          returnToToday({
            tone: "warning",
            title: "Cần kiểm tra trạng thái hồ sơ",
            message,
          });
        }}
      />
    );
  }

  if (screen === "chat" && todayState?.kind === "active") {
    return (
      <ChatScreen
        key={`${todayState.profile.id}:${todayState.trainee.id}:${todayState.trainee.assigned_pt_id}`}
        traineeId={todayState.trainee.id}
        ptId={todayState.trainee.assigned_pt_id}
        learnerId={todayState.profile.id}
        coachName={todayState.coachName}
        onBack={() => setScreen("today")}
        onSessionExpired={handleSessionExpired}
        onAccessDenied={(message) => {
          returnToToday({
            tone: "warning",
            title: "Không thể mở cuộc trò chuyện",
            message,
          });
        }}
      />
    );
  }

  if (screen === "measurements" && todayState?.kind === "active") {
    return (
      <MeasurementsScreen
        key={`${todayState.profile.id}:${todayState.trainee.id}`}
        traineeId={todayState.trainee.id}
        traineeName={todayState.profile.display_name}
        coachName={todayState.coachName}
        onBack={() => setScreen("today")}
        onSessionExpired={handleSessionExpired}
      />
    );
  }

  return (
    <TodayScreen
      todayState={todayState}
      loading={todayLoading}
      refreshing={todayRefreshing}
      error={todayError}
      notice={todayNotice}
      signingOut={signingOut}
      onRefresh={() => {
        if (sessionScope) void refreshToday(sessionScope, true);
      }}
      onOpenCheckin={() => {
        setTodayNotice(null);
        setScreen("checkin");
      }}
      onOpenChat={() => {
        setTodayNotice(null);
        setScreen("chat");
      }}
      onOpenMeasurements={() => {
        setTodayNotice(null);
        setScreen("measurements");
      }}
      onSignOut={() => {
        if (sessionScope !== sessionRef.current) return;
        void endSession("Bạn đã đăng xuất khỏi thiết bị này.", false);
      }}
      onDismissNotice={() => setTodayNotice(null)}
    />
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular: require("../assets/fonts/be-vietnam-pro-0.ttf"),
    BeVietnamPro_500Medium: require("../assets/fonts/be-vietnam-pro-1.ttf"),
    BeVietnamPro_600SemiBold: require("../assets/fonts/be-vietnam-pro-2.ttf"),
    BeVietnamPro_700Bold: require("../assets/fonts/be-vietnam-pro-3.ttf"),
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const configResult = getSupabaseConfigStatus();

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {configResult.ok ? (
        <AuthenticatedApp supabaseUrl={configResult.config.supabaseUrl} />
      ) : (
        <ConfigBlockedView message={configResult.message} />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centeredRoot: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  bootSpinner: {
    marginTop: spacing.lg,
  },
  bootText: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  configCard: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.base,
  },
  configTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 20,
    color: colors.forest,
  },
  configHelp: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
});
