import { useState } from "react";
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput, ActivityIndicator, RefreshControl, Platform,
} from "react-native";
import { Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

type AuditLogItem = {
  id: number;
  adminId: number;
  adminName: string | null;
  employeeId: number;
  employeeName: string | null;
  attendanceId: number | null;
  date: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "OVERRIDE";
  previousState: {
    status?: string;
    checkIn?: string | null;
    checkOut?: string | null;
    note?: string | null;
  } | null;
  newState: {
    status?: string;
    checkIn?: string | null;
    checkOut?: string | null;
    note?: string | null;
  } | null;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
};

function formatTime(iso: string): string {
  if (!iso) return "—";
  try {
    let cleanIso = String(iso).trim().replace(" ", "T");
    if (!cleanIso.endsWith("Z") && !cleanIso.includes("+") && !cleanIso.includes("-")) {
      cleanIso += "Z";
    }
    const d = new Date(cleanIso);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function prettyStatus(st?: string | null): string {
  if (!st) return "—";
  if (st === "present") return "Present";
  if (st === "absent") return "Absent";
  if (st === "half_day") return "Half Day";
  if (st === "paid_leave") return "Paid Leave";
  if (st === "week_off") return "Week Off";
  return st;
}

const ACTION_CONFIG: Record<string, { bg: string; text: string; icon: keyof typeof Ionicons.glyphMap }> = {
  CREATE: { bg: "#DCFCE7", text: "#16A34A", icon: "add-circle-outline" },
  UPDATE: { bg: "#DBEAFE", text: "#2563EB", icon: "create-outline" },
  OVERRIDE: { bg: "#FEF3C7", text: "#D97706", icon: "options-outline" },
  DELETE: { bg: "#FEE2E2", text: "#DC2626", icon: "trash-outline" },
};

function DiffRow({ label, oldVal, newVal, colors }: { label: string; oldVal?: string | null; newVal?: string | null; colors: any }) {
  if (!oldVal && !newVal) return null;
  if (oldVal === newVal) return null;

  return (
    <View style={styles.diffRow}>
      <Text style={[styles.diffLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <View style={styles.diffValuesContainer}>
        <View style={[styles.diffBadgeOld, { backgroundColor: colors.muted }]}>
          <Text style={[styles.diffOldText, { color: colors.mutedForeground }]} numberOfLines={1}>{oldVal || "None"}</Text>
        </View>
        <Ionicons name="arrow-forward" size={12} color={colors.primary} style={{ marginHorizontal: 6 }} />
        <View style={[styles.diffBadgeNew, { backgroundColor: colors.primary + "18" }]}>
          <Text style={[styles.diffNewText, { color: colors.primary }]} numberOfLines={1}>{newVal || "None"}</Text>
        </View>
      </View>
    </View>
  );
}

export default function AttendanceAuditLogsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");

  const { data: logs, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["attendance-audit-logs"],
    queryFn: () => customFetch<AuditLogItem[]>("/api/attendance-audit-logs"),
    throwOnError: false,
  });

  const filteredLogs = (logs ?? []).filter((item) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      item.employeeName?.toLowerCase().includes(q) ||
      item.adminName?.toLowerCase().includes(q) ||
      item.date.includes(q) ||
      item.action.toLowerCase().includes(q)
    );
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: "Attendance Audit Logs" }} />

      {/* Enterprise Search Header */}
      <View style={[styles.searchContainer, { backgroundColor: colors.background }]}>
        <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={18} color={colors.mutedForeground} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            value={search}
            onChangeText={setSearch}
            placeholder="Search by employee, admin, or date..."
            placeholderTextColor={colors.mutedForeground}
          />
          {search ? (
            <Pressable onPress={() => setSearch("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredLogs}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => refetch()} tintColor={colors.primary} />
          }
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="shield-checkmark-outline" size={56} color={colors.mutedForeground} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No Audit Logs Found</Text>
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                {search ? "Try adjusting your search query" : "Admin attendance modifications will be logged here securely"}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const act = ACTION_CONFIG[item.action] ?? ACTION_CONFIG.UPDATE;
            const prev = item.previousState;
            const curr = item.newState;

            return (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {/* Header Row */}
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.adminTitle, { color: colors.foreground }]} numberOfLines={1}>
                      {item.adminName ? `${item.adminName}` : "System Admin"}
                    </Text>
                    <Text style={[styles.timestamp, { color: colors.mutedForeground }]}>
                      {formatTime(item.createdAt)}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: act.bg }]}>
                    <Ionicons name={act.icon} size={12} color={act.text} />
                    <Text style={[styles.badgeText, { color: act.text }]}>{item.action}</Text>
                  </View>
                </View>

                {/* Employee Target info */}
                <View style={[styles.targetRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <View style={[styles.targetAvatar, { backgroundColor: colors.primary + "22" }]}>
                    <Text style={[styles.targetAvatarText, { color: colors.primary }]}>
                      {(item.employeeName ?? "E").charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.empName, { color: colors.foreground }]} numberOfLines={1}>
                      {item.employeeName ?? `Employee #${item.employeeId}`}
                    </Text>
                    <Text style={[styles.dateText, { color: colors.mutedForeground }]}>
                      Attendance Date: {item.date}
                    </Text>
                  </View>
                </View>

                {/* Diff Comparison Box */}
                <View style={[styles.diffBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[styles.diffHeader, { color: colors.mutedForeground }]}>MODIFICATION DIFF</Text>
                  {prev || curr ? (
                    <>
                      <DiffRow
                        label="Status"
                        oldVal={prettyStatus(prev?.status)}
                        newVal={prettyStatus(curr?.status)}
                        colors={colors}
                      />
                      <DiffRow
                        label="Check In"
                        oldVal={prev?.checkIn}
                        newVal={curr?.checkIn}
                        colors={colors}
                      />
                      <DiffRow
                        label="Check Out"
                        oldVal={prev?.checkOut}
                        newVal={curr?.checkOut}
                        colors={colors}
                      />
                      <DiffRow
                        label="Note"
                        oldVal={prev?.note}
                        newVal={curr?.note}
                        colors={colors}
                      />
                    </>
                  ) : (
                    <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Inter_400Regular" }}>
                      New attendance record created
                    </Text>
                  )}
                </View>

                {item.reason ? (
                  <View style={styles.reasonContainer}>
                    <Ionicons name="information-circle-outline" size={14} color={colors.mutedForeground} />
                    <Text style={[styles.reasonText, { color: colors.mutedForeground }]} numberOfLines={2}>
                      Reason: {item.reason}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 8, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold", marginTop: 8 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
  searchContainer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  list: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  card: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 12, ...Platform.select({
    ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
    android: { elevation: 2 },
  })},
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  adminTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  timestamp: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  badgeText: { fontSize: 11, fontFamily: "Inter_700Bold", letterSpacing: 0.3 },
  targetRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, borderWidth: 1 },
  targetAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  targetAvatarText: { fontSize: 15, fontFamily: "Inter_700Bold" },
  empName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  dateText: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  diffBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 8 },
  diffHeader: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.8 },
  diffRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  diffLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", width: 75 },
  diffValuesContainer: { flexDirection: "row", alignItems: "center", flex: 1, justifyContent: "flex-end" },
  diffBadgeOld: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, maxWidth: 100 },
  diffOldText: { fontSize: 11, fontFamily: "Inter_500Medium", textDecorationLine: "line-through" },
  diffBadgeNew: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, maxWidth: 100 },
  diffNewText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  reasonContainer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  reasonText: { fontSize: 12, fontFamily: "Inter_400Regular", fontStyle: "italic", flex: 1 },
});
