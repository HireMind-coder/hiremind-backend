import { useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Platform, Pressable, Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/contexts/AuthContext";
import { router } from "expo-router";
import { useListAttendance, useListTasks } from "@workspace/api-client-react";

function getFormattedToday(): string {
  try {
    return new Date().toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "long",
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
  onPress,
}: {
  label: string;
  value: string | number;
  subtext: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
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
    </Pressable>
  );
}

const QUICK_ACTIONS: Array<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  href: string;
  bg: string;
  color: string;
}> = [
  { label: "Request Leave", icon: "airplane-outline", href: "/request-leave", bg: "#FEF3C7", color: "#D97706" },
  { label: "Holiday List", icon: "calendar-outline", href: "/employee-holidays", bg: "#FCE7F3", color: "#DB2777" },
  { label: "My Documents", icon: "folder-open-outline", href: "/documents", bg: "#DBEAFE", color: "#2563EB" },
  { label: "Refer a Friend", icon: "gift-outline", href: "/refer-a-friend", bg: "#D1FAE5", color: "#059669" },
];

export default function EmployeeDashboard() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const now = new Date();
  const [refreshing, setRefreshing] = useState(false);

  const { data: attendance, refetch: refetchAttendance } = useListAttendance({
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });

  const { data: tasks, refetch: refetchTasks } = useListTasks({});

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetchAttendance(), refetchTasks()]);
    setRefreshing(false);
  };

  const empId = (user as any)?.employeeId;
  const myAttendance = (attendance ?? []).filter((a: any) => a.employeeId === empId);
  const myTasks = (tasks ?? []).filter((t: any) => t.employeeId === empId);

  const presentDays = myAttendance.filter((a: any) => a.status === "present").length;
  const absentDays = myAttendance.filter((a: any) => a.status === "absent").length;
  const pendingTasks = myTasks.filter((t: any) => t.status !== "completed").length;
  const completedTasks = myTasks.filter((t: any) => t.status === "completed").length;

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const todayAttendance = myAttendance.find((a: any) => a.date === todayStr);

  const topPadding = Platform.OS === "web" ? 67 : 0;

  const getStatusBadge = () => {
    if (!todayAttendance) {
      return { label: "Not Marked", color: "#6B7280", bg: "#F3F4F6", icon: "help-circle-outline" };
    }
    if (todayAttendance.status === "present") {
      return { label: "Present Today", color: "#10B981", bg: "#D1FAE5", icon: "checkmark-circle" };
    }
    if (todayAttendance.status === "half_day") {
      return { label: "Half Day", color: "#D97706", bg: "#FEF3C7", icon: "remove-circle" };
    }
    return { label: "Absent", color: "#EF4444", bg: "#FEE2E2", icon: "close-circle" };
  };

  const statusCfg = getStatusBadge();

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.background }]}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {/* Employee Hero Header */}
      <View style={[styles.headerContainer, { paddingTop: topPadding + 12 }]}>
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <View style={styles.roleBadge}>
              <View style={[styles.liveDot, { backgroundColor: "#10B981" }]} />
              <Text style={styles.roleBadgeText}>Employee Portal</Text>
            </View>
            <Text style={[styles.greetingTitle, { color: colors.foreground }]} numberOfLines={1}>
              Hello, {user?.name?.split(" ")[0]} 👋
            </Text>
            <Text style={[styles.dateSubtitle, { color: colors.mutedForeground }]}>
              {getFormattedToday()}
            </Text>
          </View>

          <Pressable onPress={() => router.push("/(employee)/profile" as never)}>
            {user?.photoUrl || user?.facePhotoUrl ? (
              <Image source={{ uri: user.photoUrl || user.facePhotoUrl! }} style={styles.headerAvatarImage} />
            ) : (
              <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
                <Text style={styles.avatarText}>{user?.name?.charAt(0) ?? "E"}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {/* Today's Punch Card */}
        <View style={[styles.todayCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.todayCardHeader}>
            <Text style={[styles.todayTitle, { color: colors.foreground }]}>Today's Attendance</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusCfg.bg }]}>
              <Ionicons name={statusCfg.icon as any} size={14} color={statusCfg.color} />
              <Text style={[styles.statusText, { color: statusCfg.color }]}>{statusCfg.label}</Text>
            </View>
          </View>

          <View style={[styles.timeRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={styles.timeCol}>
              <Ionicons name="log-in-outline" size={16} color="#10B981" />
              <View style={{ flex: 1 }}>
                <Text style={[styles.timeLabel, { color: colors.mutedForeground }]}>Check In</Text>
                <Text style={[styles.timeValue, { color: colors.foreground }]}>
                  {todayAttendance?.checkIn || "—"}
                </Text>
              </View>
            </View>

            <View style={[styles.timeDivider, { backgroundColor: colors.border }]} />

            <View style={styles.timeCol}>
              <Ionicons name="log-out-outline" size={16} color="#EF4444" />
              <View style={{ flex: 1 }}>
                <Text style={[styles.timeLabel, { color: colors.mutedForeground }]}>Check Out</Text>
                <Text style={[styles.timeValue, { color: colors.foreground }]}>
                  {todayAttendance?.checkOut || "—"}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Employee KPI Stats */}
      <View style={styles.statsGrid}>
        <StatCard
          label="Present Days"
          value={presentDays}
          subtext="This Month"
          icon="checkmark-circle-outline"
          color="#10B981"
          bg="#D1FAE5"
          onPress={() => router.push("/(employee)/attendance")}
        />

        <StatCard
          label="Absent Days"
          value={absentDays}
          subtext="This Month"
          icon="close-circle-outline"
          color="#EF4444"
          bg="#FEE2E2"
          onPress={() => router.push("/(employee)/attendance")}
        />

        <StatCard
          label="Pending Tasks"
          value={pendingTasks}
          subtext="Assigned To-Do"
          icon="time-outline"
          color="#F59E0B"
          bg="#FEF3C7"
          onPress={() => router.push("/(employee)/tasks")}
        />

        <StatCard
          label="Completed Tasks"
          value={completedTasks}
          subtext="Finished Items"
          icon="checkmark-done-circle-outline"
          color="#0EA5E9"
          bg="#E0F2FE"
          onPress={() => router.push("/(employee)/tasks")}
        />
      </View>

      {/* Quick Action Tiles */}
      <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>QUICK SERVICES</Text>
      <View style={styles.actionsGrid}>
        {QUICK_ACTIONS.map((a) => (
          <Pressable
            key={a.label}
            onPress={() => router.push(a.href as any)}
            style={({ pressed }) => [
              styles.actionTile,
              { backgroundColor: colors.card, borderColor: colors.border },
              pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
            ]}
          >
            <View style={[styles.actionIcon, { backgroundColor: a.bg }]}>
              <Ionicons name={a.icon} size={22} color={a.color} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.foreground }]} numberOfLines={1}>
              {a.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Recent Attendance Activity */}
      {myAttendance.length > 0 && (
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Recent Attendance</Text>
            <Pressable onPress={() => router.push("/(employee)/attendance")}>
              <Text style={[styles.sectionLink, { color: colors.primary }]}>View All</Text>
            </Pressable>
          </View>

          {myAttendance.slice(0, 5).map((a: any, idx: number) => {
            const isPresent = a.status === "present";
            const isHalf = a.status === "half_day";
            const color = isPresent ? "#10B981" : isHalf ? "#D97706" : "#EF4444";
            const bg = isPresent ? "#D1FAE5" : isHalf ? "#FEF3C7" : "#FEE2E2";

            return (
              <View
                key={a.id || idx}
                style={[styles.attRow, { borderTopColor: colors.border, borderTopWidth: idx > 0 ? 1 : 0 }]}
              >
                <View style={styles.attDateCol}>
                  <Text style={[styles.attDate, { color: colors.foreground }]}>
                    {new Date(a.date).toLocaleDateString("en", { day: "numeric", month: "short" })}
                  </Text>
                </View>

                <View style={styles.attTimeCol}>
                  <Text style={[styles.attTime, { color: colors.mutedForeground }]}>
                    {a.checkIn ? `In: ${a.checkIn}` : "—"}
                    {a.checkOut ? `  •  Out: ${a.checkOut}` : ""}
                  </Text>
                </View>

                <View style={[styles.attBadge, { backgroundColor: bg }]}>
                  <Text style={{ color, fontSize: 11, fontFamily: "Inter_700Bold" }}>
                    {isPresent ? "Present" : isHalf ? "Half Day" : "Absent"}
                  </Text>
                </View>
              </View>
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

  headerContainer: { paddingHorizontal: 16, paddingBottom: 16 },
  headerTop: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  roleBadge: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  roleBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: "#10B981", letterSpacing: 0.5, textTransform: "uppercase" },
  greetingTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  dateSubtitle: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  avatarCircle: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  headerAvatarImage: { width: 44, height: 44, borderRadius: 22 },
  avatarText: { color: "#fff", fontSize: 18, fontFamily: "Inter_700Bold" },

  todayCard: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 14, ...Platform.select({
    ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6 },
    android: { elevation: 2 },
  })},
  todayCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  todayTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  timeRow: { flexDirection: "row", borderRadius: 12, borderWidth: 1, padding: 12, alignItems: "center" },
  timeCol: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  timeDivider: { width: 1, height: 32, marginHorizontal: 12 },
  timeLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  timeValue: { fontSize: 14, fontFamily: "Inter_700Bold", marginTop: 1 },

  statsGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 16, gap: 12, marginBottom: 16 },
  statCard: { width: "48%", borderRadius: 18, padding: 16, borderWidth: 1, gap: 6, ...Platform.select({
    ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 5 },
    android: { elevation: 1 },
  })},
  statHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  statIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statValue: { fontSize: 28, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  statSubtext: { fontSize: 11, fontFamily: "Inter_400Regular" },

  sectionHeader: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8, marginBottom: 8, paddingHorizontal: 20 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 16, gap: 12, marginBottom: 20 },
  actionTile: { width: "48%", borderRadius: 16, padding: 14, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 12, ...Platform.select({
    ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 4 },
    android: { elevation: 1 },
  })},
  actionIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },

  section: { marginHorizontal: 16, marginBottom: 16, borderRadius: 18, padding: 16, borderWidth: 1, ...Platform.select({
    ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6 },
    android: { elevation: 1 },
  })},
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  sectionLink: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  attRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 10 },
  attDateCol: { width: 60 },
  attDate: { fontSize: 13, fontFamily: "Inter_700Bold" },
  attTimeCol: { flex: 1 },
  attTime: { fontSize: 12, fontFamily: "Inter_400Regular" },
  attBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
});
