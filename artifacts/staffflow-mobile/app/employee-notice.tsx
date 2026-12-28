import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, ActivityIndicator } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { DatePickerModal } from "@/components/DatePickerModal";

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function prettyDate(ymd: string): string {
  if (!ymd) return "Select date";
  return new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function EmployeeNoticeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { employeeId, name, noticeStart, lastWorkingDay } = useLocalSearchParams<{
    employeeId: string;
    name?: string;
    noticeStart?: string;
    lastWorkingDay?: string;
  }>();

  const alreadyOnNotice = !!noticeStart;
  const [start, setStart] = useState(noticeStart || todayYmd());
  const [lastDay, setLastDay] = useState(lastWorkingDay || "");
  const [picker, setPicker] = useState<null | "start" | "last">(null);

  const save = useMutation({
    mutationFn: (body: { noticeStartDate: string | null; lastWorkingDay: string | null }) =>
      customFetch(`/api/employees/${employeeId}/notice`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.invalidateQueries({ predicate: (q) => JSON.stringify(q.queryKey).includes("employees") });
      queryClient.invalidateQueries({ queryKey: ["leave-policy-balances"] });
      router.back();
    },
    onError: (e: any) => Alert.alert("Could not save", e?.data?.error ?? e?.message ?? "Please try again."),
    throwOnError: false,
  });

  const submit = () => save.mutate({ noticeStartDate: start, lastWorkingDay: lastDay || null });

  const endNotice = () =>
    Alert.alert("End notice period?", `${name ?? "This employee"} will get their leave balance back and can request leave again.`, [
      { text: "Cancel", style: "cancel" },
      { text: "End notice period", style: "destructive", onPress: () => save.mutate({ noticeStartDate: null, lastWorkingDay: null }) },
    ]);

  const field = [styles.field, { borderColor: colors.border, backgroundColor: colors.card }];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: "Notice Period" }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <Text style={[styles.name, { color: colors.foreground }]}>{name ?? "Employee"}</Text>

        {alreadyOnNotice && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Currently on notice period since {prettyDate(noticeStart!)}</Text>
          </View>
        )}

        <View style={styles.info}>
          <Ionicons name="information-circle-outline" size={20} color="#92400E" />
          <Text style={styles.infoText}>
            During the notice period the employee gets NO leave. Their leave balance counts as 0 and they cannot request
            leave. If you end the notice period later, the balance comes back.
          </Text>
        </View>

        <Text style={[styles.label, { color: colors.mutedForeground }]}>Notice period starts on *</Text>
        <Pressable onPress={() => setPicker("start")} style={field}>
          <Text style={[styles.fieldText, { color: colors.foreground }]}>{prettyDate(start)}</Text>
          <Ionicons name="calendar-outline" size={18} color={colors.mutedForeground} />
        </Pressable>

        <Text style={[styles.label, { color: colors.mutedForeground, marginTop: 18 }]}>Last working day (optional)</Text>
        <Pressable onPress={() => setPicker("last")} style={field}>
          <Text style={[styles.fieldText, { color: lastDay ? colors.foreground : colors.mutedForeground }]}>
            {lastDay ? prettyDate(lastDay) : "Not set"}
          </Text>
          {lastDay ? (
            <Pressable hitSlop={10} onPress={() => setLastDay("")}>
              <Ionicons name="close-circle" size={20} color={colors.mutedForeground} />
            </Pressable>
          ) : (
            <Ionicons name="calendar-outline" size={18} color={colors.mutedForeground} />
          )}
        </Pressable>

        <Pressable
          onPress={submit}
          disabled={save.isPending}
          style={({ pressed }) => [styles.btn, { backgroundColor: "#DC2626" }, pressed && { opacity: 0.85 }]}
        >
          {save.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>{alreadyOnNotice ? "Update notice period" : "Start notice period"}</Text>
          )}
        </Pressable>

        {alreadyOnNotice && (
          <Pressable
            onPress={endNotice}
            disabled={save.isPending}
            style={[styles.btn, { backgroundColor: "transparent", borderWidth: 1.5, borderColor: colors.primary, marginTop: 12 }]}
          >
            <Text style={[styles.btnText, { color: colors.primary }]}>End notice period</Text>
          </Pressable>
        )}
      </ScrollView>

      <DatePickerModal
        visible={picker === "start"}
        value={start}
        onSelect={(d) => { setStart(d); if (lastDay && lastDay < d) setLastDay(""); }}
        onClose={() => setPicker(null)}
      />
      <DatePickerModal
        visible={picker === "last"}
        value={lastDay || start}
        minDate={start}
        onSelect={setLastDay}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 22, fontFamily: "Inter_700Bold", marginBottom: 10 },
  badge: { alignSelf: "flex-start", backgroundColor: "#FEE2E2", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, marginBottom: 12 },
  badgeText: { color: "#B91C1C", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  info: {
    flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 14, borderRadius: 12, marginBottom: 20,
    backgroundColor: "#FEF3C7", borderWidth: 1, borderColor: "#FCD34D",
  },
  infoText: { flex: 1, color: "#92400E", fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 19 },
  label: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginBottom: 8 },
  field: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 14 },
  fieldText: { fontSize: 16, fontFamily: "Inter_500Medium" },
  btn: { marginTop: 28, borderRadius: 12, paddingVertical: 15, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
