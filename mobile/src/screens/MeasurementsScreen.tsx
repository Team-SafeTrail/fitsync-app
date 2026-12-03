import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ActivityIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  RefreshIcon,
} from "../components/Icons";
import { InlineBanner } from "../components/InlineBanner";
import { PrimaryButton } from "../components/PrimaryButton";
import {
  formatMeasurementSource,
  formatMeasurementValue,
  loadTraineeVerifiedMeasurements,
  type VerifiedMeasurementRecord,
} from "../features/measurements/measurements-api";
import { getSupabaseClient } from "../lib/supabase";
import { formatVietnamTimestamp } from "../lib/vietnam-date";
import { colors, fonts, radius, spacing, touchTarget } from "../theme/tokens";

type MeasurementsScreenProps = {
  traineeId: string;
  traineeName: string;
  coachName: string | null;
  onBack: () => void;
  onSessionExpired: (message: string) => void;
};

type LoadCycle = {
  issued: number;
  applied: number;
};

export function MeasurementsScreen({
  traineeId,
  traineeName,
  coachName,
  onBack,
  onSessionExpired,
}: MeasurementsScreenProps) {
  const insets = useSafeAreaInsets();
  const screenScopeRef = useRef<object | null>(null);
  const loadCycleRef = useRef<LoadCycle>({ issued: 0, applied: 0 });

  const [records, setRecords] = useState<VerifiedMeasurementRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    screenScopeRef.current = {};
    return () => {
      screenScopeRef.current = null;
    };
  }, []);

  const fetchMeasurements = useCallback(
    async (isPullRefresh = false) => {
      const scope = screenScopeRef.current;
      if (!scope) return;

      loadCycleRef.current = { issued: 0, applied: 0 };
      const cycle = loadCycleRef.current;
      const order = ++cycle.issued;
      const isCurrent = () =>
        scope === screenScopeRef.current && cycle === loadCycleRef.current;

      setLoading(!isPullRefresh);
      setRefreshing(isPullRefresh);
      setError(null);

      try {
        const result = await loadTraineeVerifiedMeasurements(getSupabaseClient(), {
          traineeId,
        });
        if (!isCurrent() || order <= cycle.applied) return;

        if (result.kind === "session_expired") {
          onSessionExpired("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
          return;
        }

        cycle.applied = order;
        setRecords(result.records);
      } catch (err) {
        if (!isCurrent() || order <= cycle.applied) return;
        setError(
          err instanceof Error
            ? err.message
            : "Chưa tải được lịch sử chỉ số đã xác minh.",
        );
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [onSessionExpired, traineeId],
  );

  useEffect(() => {
    void fetchMeasurements(false);
  }, [fetchMeasurements]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  const latest = records && records.length > 0 ? records[0] : null;

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top, spacing.md) + spacing.xs },
        ]}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Quay lại Hôm nay"
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.buttonPressed,
          ]}
        >
          <ArrowLeftIcon color={colors.forest} />
        </Pressable>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Tiến trình của bạn
          </Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {coachName ? `${traineeName} · PT ${coachName}` : traineeName}
          </Text>
        </View>

        <Pressable
          onPress={() => void fetchMeasurements(true)}
          disabled={loading || refreshing}
          accessibilityRole="button"
          accessibilityLabel="Tải lại chỉ số đã xác minh"
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.buttonPressed,
          ]}
        >
          <RefreshIcon color={colors.forest} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchMeasurements(true)}
            tintColor={colors.jade}
            colors={[colors.jade]}
          />
        }
      >
        <View style={styles.container}>
          {loading && records === null ? (
            <View style={styles.stateSurface}>
              <ActivityIndicator size="small" color={colors.jade} />
              <Text style={styles.stateTitle}>Đang tải lịch sử chỉ số...</Text>
              <Text style={styles.stateBody}>
                Đang đọc các bản ghi InBody đã được PT xác minh cho hồ sơ của bạn.
              </Text>
            </View>
          ) : error && records === null ? (
            <View style={styles.stateSurface}>
              <InlineBanner
                tone="error"
                title="Chưa tải được lịch sử chỉ số"
                message={error}
              />
              <View style={styles.actionRow}>
                <PrimaryButton
                  label="Thử lại"
                  onPress={() => void fetchMeasurements(false)}
                />
                <PrimaryButton
                  label="Về Hôm nay"
                  variant="secondary"
                  onPress={onBack}
                />
              </View>
            </View>
          ) : (
            <>
              {error ? (
                <InlineBanner
                  tone="error"
                  title="Không thể làm mới"
                  message={error}
                />
              ) : null}

              {records && records.length === 0 ? (
                <View style={styles.stateSurface}>
                  <View style={styles.emptyHeader}>
                    <ActivityIcon size={20} color={colors.jade} />
                    <Text style={styles.stateTitle}>
                      Chưa có bản ghi đã xác minh
                    </Text>
                  </View>
                  <Text style={styles.stateBody}>
                    Các chỉ số cơ thể chỉ hiển thị sau khi PT nhập hoặc đối chiếu và
                    xác nhận lưu. Bản nháp chưa duyệt sẽ không xuất hiện tại đây.
                  </Text>
                  <PrimaryButton
                    label="Về Hôm nay"
                    variant="secondary"
                    onPress={onBack}
                  />
                </View>
              ) : latest && records ? (
                <>
                  <View style={styles.summarySurface}>
                    <View style={styles.summaryTopRow}>
                      <View style={styles.verifiedBadge}>
                        <CheckCircleIcon size={14} color={colors.success} />
                        <Text style={styles.verifiedBadgeText}>
                          Lần ghi nhận mới nhất
                        </Text>
                      </View>
                      <Text style={styles.countText}>
                        {records.length} bản ghi đã duyệt
                      </Text>
                    </View>

                    <Text style={styles.latestTimestamp}>
                      {formatVietnamTimestamp(latest.recordedAt)}
                    </Text>

                    <View style={styles.summaryMetricsRow}>
                      <View style={styles.summaryMetricCell}>
                        <Text style={styles.metricLabel}>Cân nặng</Text>
                        <Text style={styles.summaryMetricValue}>
                          {formatMeasurementValue(latest.weightKg, "kg")}
                        </Text>
                      </View>
                      <View style={styles.summaryMetricCell}>
                        <Text style={styles.metricLabel}>Cơ xương</Text>
                        <Text style={styles.summaryMetricValue}>
                          {formatMeasurementValue(latest.skeletalMuscleMassKg, "kg")}
                        </Text>
                      </View>
                      <View style={styles.summaryMetricCell}>
                        <Text style={styles.metricLabel}>Tỷ lệ mỡ</Text>
                        <Text style={styles.summaryMetricValue}>
                          {formatMeasurementValue(latest.percentBodyFat, "%")}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Lịch sử bản ghi</Text>
                    <Text style={styles.sectionHelper}>
                      Xếp theo thời điểm PT ghi nhận (GMT+7)
                    </Text>
                  </View>

                  <View style={styles.recordList}>
                    {records.map((record) => (
                      <View key={record.id} style={styles.recordCard}>
                        <View style={styles.recordHeader}>
                          <View style={styles.recordHeaderLeft}>
                            <View style={styles.verifiedBadge}>
                              <CheckCircleIcon size={14} color={colors.success} />
                              <Text style={styles.verifiedBadgeText}>
                                Đã xác minh
                              </Text>
                            </View>
                            <Text style={styles.recordDate}>
                              {formatVietnamTimestamp(record.recordedAt)}
                            </Text>
                          </View>
                          <Text style={styles.sourceTag}>
                            {formatMeasurementSource(record.source)}
                          </Text>
                        </View>

                        <View style={styles.metricsGrid}>
                          <View style={styles.metricRow}>
                            <Text style={styles.metricLabel}>Cân nặng</Text>
                            <Text style={styles.metricValue}>
                              {formatMeasurementValue(record.weightKg, "kg")}
                            </Text>
                          </View>
                          <View style={styles.metricRow}>
                            <Text style={styles.metricLabel}>Khối cơ xương</Text>
                            <Text style={styles.metricValue}>
                              {formatMeasurementValue(
                                record.skeletalMuscleMassKg,
                                "kg",
                              )}
                            </Text>
                          </View>
                          <View style={styles.metricRow}>
                            <Text style={styles.metricLabel}>Khối mỡ</Text>
                            <Text style={styles.metricValue}>
                              {formatMeasurementValue(record.bodyFatMassKg, "kg")}
                            </Text>
                          </View>
                          <View style={styles.metricRow}>
                            <Text style={styles.metricLabel}>Tỷ lệ mỡ</Text>
                            <Text style={styles.metricValue}>
                              {formatMeasurementValue(record.percentBodyFat, "%")}
                            </Text>
                          </View>
                          <View style={[styles.metricRow, styles.metricRowLast]}>
                            <Text style={styles.metricLabel}>Tổng nước</Text>
                            <Text style={styles.metricValue}>
                              {formatMeasurementValue(
                                record.totalBodyWaterLiters,
                                "L",
                              )}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.nutritionBox}>
                          <View style={styles.nutritionHeader}>
                            <Text style={styles.nutritionTitle}>
                              Mục tiêu dinh dưỡng
                            </Text>
                            <Text style={styles.draftPill}>Bản nháp coaching</Text>
                          </View>
                          <Text style={styles.nutritionDisclaimer}>
                            Có thể điều chỉnh bởi PT, không phải chỉ định y khoa.
                          </Text>
                          <View style={styles.nutritionGrid}>
                            <View style={styles.nutritionItem}>
                              <Text style={styles.nutritionLabel}>Năng lượng</Text>
                              <Text style={styles.nutritionValue}>
                                {formatMeasurementValue(
                                  record.targetCalories,
                                  "kcal",
                                )}
                              </Text>
                            </View>
                            <View style={styles.nutritionItem}>
                              <Text style={styles.nutritionLabel}>Protein</Text>
                              <Text style={styles.nutritionValue}>
                                {formatMeasurementValue(
                                  record.targetProteinGrams,
                                  "g",
                                )}
                              </Text>
                            </View>
                            <View style={styles.nutritionItem}>
                              <Text style={styles.nutritionLabel}>Carb</Text>
                              <Text style={styles.nutritionValue}>
                                {formatMeasurementValue(
                                  record.targetCarbGrams,
                                  "g",
                                )}
                              </Text>
                            </View>
                            <View style={styles.nutritionItem}>
                              <Text style={styles.nutritionLabel}>Chất béo</Text>
                              <Text style={styles.nutritionValue}>
                                {formatMeasurementValue(record.targetFatGrams, "g")}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
    </View>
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
    gap: spacing.md,
  },
  iconButton: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    color: colors.forest,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  container: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    gap: spacing.lg,
  },
  stateSurface: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.base,
  },
  emptyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  stateTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.forest,
  },
  stateBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  actionRow: {
    gap: spacing.sm,
  },
  summarySurface: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  summaryTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  verifiedBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.success,
  },
  countText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  latestTimestamp: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
    fontVariant: ["tabular-nums"],
  },
  summaryMetricsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  summaryMetricCell: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  summaryMetricValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.forest,
    fontVariant: ["tabular-nums"],
  },
  sectionHeader: {
    gap: 2,
  },
  sectionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.forest,
  },
  sectionHelper: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  recordList: {
    gap: spacing.base,
  },
  recordCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  recordHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  recordHeaderLeft: {
    gap: spacing.xs,
    flexShrink: 1,
  },
  recordDate: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.forest,
    fontVariant: ["tabular-nums"],
  },
  sourceTag: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  metricsGrid: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  metricRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  metricLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  metricValue: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.forest,
    fontVariant: ["tabular-nums"],
  },
  nutritionBox: {
    backgroundColor: colors.canvas,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  nutritionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  nutritionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.forest,
  },
  draftPill: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.jade,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  nutritionDisclaimer: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  nutritionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  nutritionItem: {
    width: "47%",
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: 2,
  },
  nutritionLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  nutritionValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.forest,
    fontVariant: ["tabular-nums"],
  },
});
