import { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, Switch, TextInput, Alert, ActivityIndicator, RefreshControl,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { DatePickerModal } from "@/components/DatePickerModal";
import { Stack } from "expo-router";

type Policy = {
  enabled: boolean;
  probationMonths: number;
  probationPerMonth: number;
  regularPerMonth: number;
  startDate: string;
};

type BalanceRow = {
  id: number;
  name: string;
  department: string | null;
  joiningDate: string | null;
  onNotice: boolean;
  inProbation: boolean;
  currentRate: number;
  accrued: number;
  used: number;
  pending: number;
  balance: number;
};

type Balances = { enabled: boolean; employees: BalanceRow[] };

const POLICY_KEY = ["leave-policy"];
const BALANCES_KEY = ["leave-policy-balances"];

function num(text: string): number {
  return Number(text.replace(/[^0-9.]/g, ""));
}

function prettyDate(ymd: string): string {
  if (!ymd) return "Select date";
  return new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function errText(e: any): string {
  return e?.data?.error ?? e?.message ?? "Something went wrong. Please try again.";
}

export default function LeavePolicyScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [enabled, setEnabled] = useState(false);
  const [probMonths, setProbMonths] = useState("6");
  const [probPer, setProbPer] = useState("1");
  const [regPer, setRegPer] = useState("2");
  const [startDate, setStartDate] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const policyQ = useQuery({
    queryKey: POLICY_KEY,
    queryFn: () => customFetch<Policy>("/api/leave-policy"),
    throwOnError: false,
  });

  const balancesQ = useQuery({
    queryKey: BALANCES_KEY,
    queryFn: () => customFetch<Balances>("/api/leave-policy/balances"),
    throwOnError: false,
  });

  useEffect(() => {
    if (policyQ.data && !loaded) {
      const p = policyQ.data;
      setEnabled(p.enabled);
      setProbMonths(String(p.probationMonths));
      setProbPer(String(p.probationPerMonth));
      setRegPer(String(p.regularPerMonth));
      setStartDate(p.startDate);
      setLoaded(true);
    }
  }, [policyQ.data, loaded]);

  const save = useMutation({
    mutationFn: () =>
      customFetch<Policy>("/api/leave-policy", {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          probationMonths: Math.round(num(probMonths)),
          probationPerMonth: num(probPer),
          regularPerMonth: num(regPer),
          startDate,
        }),
      }),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.setQueryData(POLICY_KEY, res);
      queryClient.invalidateQueries({ queryKey: BALANCES_KEY });
      queryClient.invalidateQueries({ queryKey: ["my-leave-summary"] });
      Alert.alert("Saved", res.enabled ? "Leave policy is ON." : "Leave policy is OFF.");
    },
    onError: (e) => Alert.alert("Could not save", errText(e)),
    throwOnError: false,
  });

  if (policyQ.isLoading || !loaded) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: "Monthly Leave Policy" }} />
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const pm = Math.min(12, Math.max(0, Math.round(num(probMonths)) || 0));
  const pp = num(probPer) || 0;
  const rp = num(regPer) || 0;
  const firstYear = pm * pp + (12 - pm) * rp;
  const regularYear = 12 * rp;

  const input = [styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }];

  const badge = (r: BalanceRow) =>
    r.onNotice
      ? { label: "On notice", color: "#DC2626", bg: "#FEE2E2" }
      : r.inProbation
        ? { label: "Probation", color: "#D97706", bg: "#FEF3C7" }
        : { label: "Regular", color: "#16A34A", bg: "#DCFCE7" };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: "Monthly Leave Policy" }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={balancesQ.isRefetching}
            onRefresh={() => balancesQ.refetch()}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Monthly leave policy</Text>
          <Text style={[styles.cardSub, { color: colors.mutedForeground }]}>
            Employees earn paid leave every month. When this is OFF, standard quotas are used.
          </Text>
        </View>
        <Switch
          value={enabled}
          onValueChange={(v) => { Haptics.selectionAsync(); setEnabled(v); }}
          trackColor={{ false: colors.border, true: colors.primary + "88" }}
          thumbColor={enabled ? colors.primary : "#f4f3f4"}
        />
      </View>

      <Text style={[styles.section, { color: colors.mutedForeground }]}>PROBATION (NEW EMPLOYEES)</Text>
      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Probation (months)</Text>
          <TextInput value={probMonths} onChangeText={setProbMonths} keyboardType="number-pad" maxLength={2} style={input} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>Leave per month</Text>
          <TextInput value={probPer} onChangeText={setProbPer} keyboardType="decimal-pad" maxLength={5} style={input} />
        </View>
      </View>

      <Text style={[styles.section, { color: colors.mutedForeground }]}>AFTER PROBATION AND OLD EMPLOYEES</Text>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>Leave per month</Text>
      <TextInput value={regPer} onChangeText={setRegPer} keyboardType="decimal-pad" maxLength={5} style={input} />

      <Text style={[styles.section, { color: colors.mutedForeground }]}>POLICY START DATE</Text>
      <Pressable onPress={() => setPickerOpen(true)} style={[input, styles.dateRow]}>
        <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium", fontSize: 15 }}>{prettyDate(startDate)}</Text>
        <Ionicons name="calendar-outline" size={18} color={colors.mutedForeground} />
      </Pressable>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Leave is counted from this date. Old employees earn from this date. New employees earn from their joining date.
      </Text>

      <View style={styles.example}>
        <Ionicons name="information-circle-outline" size={20} color="#1D7FC4" />
        <Text style={styles.exampleText}>
          {`New employee: first ${pm} month${pm === 1 ? "" : "s"} ${pp}/month, then ${rp}/month = ${firstYear} days in the first 12 months.\n`}
          {`Old employee: ${rp}/month = ${regularYear} days a year.\n`}
          {`Notice period: no leave. The balance counts as 0.`}
        </Text>
      </View>

      <Pressable
        onPress={() => save.mutate()}
        disabled={save.isPending}
        style={({ pressed }) => [styles.saveBtn, { backgroundColor: colors.primary }, pressed && { opacity: 0.85 }]}
      >
        {save.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save policy</Text>}
      </Pressable>

      <Text style={[styles.section, { color: colors.mutedForeground, marginTop: 30 }]}>EMPLOYEE LEAVE BALANCES</Text>

      {balancesQ.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} />
      ) : !balancesQ.data?.enabled ? (
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>
          Switch the policy on and save to see each employee's balance here.
        </Text>
      ) : balancesQ.data.employees.length === 0 ? (
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>No active employees.</Text>
      ) : (
        balancesQ.data.employees.map((r) => {
          const b = badge(r);
          return (
            <View key={r.id} style={[styles.empRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.empName, { color: colors.foreground }]}>{r.name}</Text>
                <Text style={[styles.empMeta, { color: colors.mutedForeground }]}>
                  Earned {r.accrued} · Used {r.used} · Pending {r.pending}
                </Text>
                <View style={[styles.badge, { backgroundColor: b.bg }]}>
                  <Text style={[styles.badgeText, { color: b.color }]}>
                    {b.label}{r.onNotice ? "" : ` · ${r.currentRate}/month`}
                  </Text>
                </View>
              </View>
              <View style={{ alignItems: "center" }}>
                <Text style={[styles.balance, { color: r.onNotice ? "#DC2626" : colors.foreground }]}>{r.balance}</Text>
                <Text style={[styles.empMeta, { color: colors.mutedForeground }]}>days left</Text>
              </View>
            </View>
          );
        })
      )}

      <DatePickerModal
        visible={pickerOpen}
        value={startDate}
        onSelect={setStartDate}
        onClose={() => setPickerOpen(false)}
      />
    </ScrollView>
  </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderWidth: 1, borderRadius: 14 },
  cardTitle: { fontSize: 16, fontFamily: "Inter_700Bold", marginBottom: 3 },
  cardSub: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  section: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8, marginTop: 22, marginBottom: 8 },
  twoCol: { flexDirection: "row", gap: 10 },
  label: { fontSize: 12, fontFamily: "Inter_500Medium", marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, fontFamily: "Inter_500Medium" },
  dateRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18, marginTop: 8 },
  example: {
    flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 18, padding: 14, borderRadius: 12,
    backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#BFDBFE",
  },
  exampleText: { flex: 1, color: "#1D4F91", fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 20 },
  saveBtn: { marginTop: 20, borderRadius: 14, paddingVertical: 15, alignItems: "center" },
  saveText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  empRow: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 8 },
  empName: { fontSize: 15, fontFamily: "Inter_700Bold" },
  empMeta: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  badge: { alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 },
  badgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  balance: { fontSize: 24, fontFamily: "Inter_700Bold" },
});
