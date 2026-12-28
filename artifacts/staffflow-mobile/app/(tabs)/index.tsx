import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/contexts/AuthContext";
import { useGetDashboardStats, useGetSmartInsights, useGetAttendanceTrend } from "@workspace/api-client-react";
import { useRouter } from "expo-router";
import { Pressable } from "react-native";

function getFormattedToday(): string {
  try {
    return new Date().toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "Today";
  }
}

function StatCard({
  label,
  value,
  subtext,
  icon,
  color,
  bg,
  progress,
  onPress,
}: {
  label: string;
  value: string | number;
  subtext: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
  progress?: number;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.statCard,
        { backgroundColor: colors.card, borderColor: colors.border },
        pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
      ]}
    >
      <View style={styles.statHeader}>
        <View style={[styles.statIcon, { backgroundColor: bg }]}>
          <Ionicons name={icon} size={20} color={color} />
        </View>
        <Ionicons name="arrow-forward" size={14} color={colors.mutedForeground} />
      </View>

      <Text style={[styles.statValue, { color: colors.foreground }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.foreground }]}>{label}</Text>
      <Text style={[styles.statSubtext, { color: colors.mutedForeground }]}>{subtext}</Text>

      {progress !== undefined && (
        <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
          <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, progress))}%`, backgroundColor: color }]} />
        </View>
      )}
    </Pressable>
  );
}

function QuickActionPill({
  label,
  icon,
  color,
  bg,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionPill,
        { backgroundColor: colors.card, borderColor: colors.border },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={[styles.actionIcon, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <Text style={[styles.actionLabel, { color: colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

function TrendBar({
  day,
  count,
  total,
  isToday,
}: {
  day: string;
  count: number;
  total: number;
  isToday?: boolean;
}) {
  const colors = useColors();
  const pct = total > 0 ? count / total : 0;
  const barHeight = `${Math.max(pct * 100, 6)}%`;

  return (
    <View style={styles.barGroup}>
      <Text style={[styles.barCount, { color: isToday ? colors.primary : colors.mutedForeground }]}>
        {count}
      </Text>
      <View style={[styles.barTrack, { backgroundColor: colors.muted }]}>
        <View
          style={[
            styles.barFill,
            {
              height: barHeight as any,
              backgroundColor: isToday ? colors.primary : "#312E81",
            },
          ]}
        />
      </View>
      <Text
        style={[
          styles.barLabel,
          {
            color: isToday ? colors.primary : colors.mutedForeground,
            fontFamily: isToday ? "Inter_700Bold" : "Inter_500Medium",
          },
        ]}
      >
        {day}
      </Text>
    </View>
  );
}

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();

  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useGetDashboardStats();
  const { data: insights, isLoading: insightsLoading } = useGetSmartInsights();
  const { data: trend, isLoading: trendLoading } = useGetAttendanceTrend();

  const isLoading = statsLoading || insightsLoading || trendLoading;

  const onRefresh = () => refetchStats();

  const topPadding = Platform.OS === "web" ? 67 : 0;

  if (isLoading) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const totalEmps = stats?.totalEmployees ?? 0;
  const presentToday = stats?.presentToday ?? 0;
  const presentPct = totalEmps > 0 ? Math.round((presentToday / totalEmps) * 100) : 0;

  const todayStr = new Date().toLocaleDateString("en", { weekday: "short" });

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.background }]}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {/* Executive Hero Header */}
      <View style={[styles.headerContainer, { paddingTop: topPadding + 12 }]}>
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <View style={styles.companyBadge}>
              <View style={[styles.liveDot, { backgroundColor: "#10B981" }]} />
              <Text style={styles.companyBadgeText}>Enterprise Portal</Text>
            </View>
            <Text style={[styles.companyTitle, { color: colors.foreground }]} numberOfLines={1}>
              {user?.companyName ?? "Workforce Management"}
            </Text>
            <Text style={[styles.dateSubtitle, { color: colors.mutedForeground }]}>
              {getFormattedToday()} · Welcome back, {user?.name?.split(" ")[0]}
            </Text>
          </View>

          <View style={styles.headerRightActions}>
            <Pressable
              onPress={() => router.push("/notifications")}
              hitSlop={10}
              style={[styles.bellBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name="notifications-outline" size={20} color={colors.foreground} />
              <View style={styles.unreadDot} />
            </Pressable>

            <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarText}>{user?.name?.charAt(0) ?? "A"}</Text>
            </View>
          </View>
        </View>

        {/* Quick Operations Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -16 }}
          contentContainerStyle={[styles.actionsScroll, { paddingHorizontal: 16 }]}
        >
          <QuickActionPill
            label="Kiosk Scan"
            icon="tv-outline"
            color="#7C3AED"
            bg="#EDE9FE"
            onPress={() => router.push("/kiosk")}
          />
          <QuickActionPill
            label="Audit Logs"
            icon="shield-checkmark-outline"
            color="#059669"
            bg="#D1FAE5"
            onPress={() => router.push("/attendance-audit-logs" as never)}
          />
          <QuickActionPill
            label="Reports"
            icon="stats-chart-outline"
            color="#D97706"
            bg="#FEF3C7"
            onPress={() => router.push("/reports")}
          />
        </ScrollView>
      </View>

      {/* Enterprise KPI Grid */}
      <View style={styles.statsGrid}>
        <StatCard
          label="Total Employees"
          value={totalEmps}
          subtext="Active Staff Members"
          icon="people-outline"
          color="#6366F1"
          bg="#EEF2FF"
          onPress={() => router.push("/(tabs)/employees")}
        />

        <StatCard
          label="Present Today"
          value={presentToday}
          subtext={`${presentPct}% Attendance Rate`}
          icon="checkmark-circle-outline"
          color="#10B981"
          bg="#D1FAE5"
          progress={presentPct}
          onPress={() => router.push("/(tabs)/attendance")}
        />

        <StatCard
          label="Pending Leaves"
          value={stats?.pendingLeaves ?? 0}
          icon="time-outline"
          color="#F59E0B"
          bg="#FEF3C7"
          subtext="Requests Awaiting Review"
          onPress={() => router.push("/leaves")}
        />

        <StatCard
          label="Active Tasks"
          value={stats?.activeTasks ?? 0}
          icon="checkbox-outline"
          color="#0EA5E9"
          bg="#E0F2FE"
          subtext="Assigned Work Items"
          onPress={() => router.push("/(tabs)/tasks")}
        />
      </View>

      {/* Attendance Trend Analytics */}
      {trend && trend.length > 0 && (
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Attendance Trend</Text>
              <Text style={[styles.sectionSub, { color: colors.mutedForeground }]}>Last 7 Days Activity</Text>
            </View>
            <Pressable onPress={() => router.push("/(tabs)/attendance")}>
              <Text style={[styles.sectionLink, { color: colors.primary }]}>View All</Text>
            </Pressable>
          </View>

          <View style={styles.trendChart}>
            {trend.map((d: any) => {
              const dayLabel = new Date(d.date).toLocaleDateString("en", { weekday: "short" });
              const isToday = dayLabel.toLowerCase() === todayStr.toLowerCase();
              return (
                <TrendBar
                  key={d.date}
                  day={dayLabel}
                  count={d.present}
                  total={d.total}
                  isToday={isToday}
                />
              );
            })}
          </View>
        </View>
      )}

      {/* Smart Insights Banners */}
      {insights && insights.length > 0 && (
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="sparkles" size={16} color="#7C3AED" />
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Smart AI Insights</Text>
            </View>
          </View>

          {insights.map((insight: any, i: number) => {
            const isWarn = insight.type === "warning";
            const isErr = insight.type === "error";
            const badgeColor = isErr ? "#EF4444" : isWarn ? "#F59E0B" : "#10B981";
            const iconName = isErr ? "alert-circle" : isWarn ? "warning" : "checkmark-circle";

            return (
              <Pressable
                key={i}
                onPress={() => {
                  if (insight.message.toLowerCase().includes("task")) {
                    router.push("/(tabs)/tasks");
                  } else {
                    router.push("/(tabs)/attendance");
                  }
                }}
                style={({ pressed }) => [
                  styles.insightRow,
                  { borderTopColor: colors.border, borderTopWidth: i > 0 ? 1 : 0 },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={[styles.insightDot, { backgroundColor: badgeColor + "22" }]}>
                  <Ionicons name={iconName as any} size={16} color={badgeColor} />
                </View>
                <Text style={[styles.insightText, { color: colors.foreground }]}>{insight.message}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={{ height: insets.bottom + (Platform.OS === "web" ? 34 : 100) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },

  headerContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  companyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  companyBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#10B981",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  companyTitle: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    lineHeight: 24,
  },
  dateSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  unreadDot: {
    position: "absolute",
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },

  actionsScroll: {
    gap: 10,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
  },
  actionIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },

  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    width: "48%",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    gap: 6,
  },
  statHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
  },
  statLabel: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  statSubtext: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    marginTop: 6,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 2,
  },

  section: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  sectionSub: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    marginTop: 1,
  },
  sectionLink: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },

  trendChart: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 100,
    gap: 8,
    paddingTop: 12,
  },
  barGroup: {
    flex: 1,
    alignItems: "center",
    height: "100%",
    justifyContent: "flex-end",
    gap: 6,
  },
  barCount: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  barTrack: {
    width: "100%",
    flex: 1,
    borderRadius: 6,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: {
    width: "100%",
    borderRadius: 6,
  },
  barLabel: {
    fontSize: 11,
  },

  insightRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  insightDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  insightText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    lineHeight: 18,
  },
});
