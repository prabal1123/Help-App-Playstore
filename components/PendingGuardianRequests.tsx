import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { supabase } from "@/supabase/supabase";

type Invite = { id: string; name: string | null; email: string | null };

export default function PendingGuardianRequests({ userId, onAccepted }: { userId: string; onAccepted: () => void }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("help_app_guardian_links")
      .select("id, guardian:help_app_profiles!help_app_guardian_links_guardian_id_fkey ( name, email )")
      .eq("user_id", userId)
      .eq("status", "pending")
      .is("requested_by", null);
    if (error) return;
    setInvites(
      (data ?? []).map((row: any) => {
        const g = Array.isArray(row.guardian) ? row.guardian[0] : row.guardian;
        return { id: row.id, name: g?.name ?? null, email: g?.email ?? null };
      })
    );
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, 10000);
      return () => clearInterval(timer);
    }, [load])
  );

  const answer = async (id: string, status: "approved" | "rejected") => {
    setBusyId(id);
    const { data, error } = await supabase
      .from("help_app_guardian_links")
      .update({ status })
      .eq("id", id)
      .select("id");
    setBusyId(null);
    if (error || !data?.length) {
      Alert.alert("Error", "Could not save your answer. Please try again.");
      return;
    }
    await load();
    if (status === "approved") onAccepted();
  };

  const confirm = (invite: Invite, status: "approved" | "rejected") => {
    const who = invite.name || invite.email || "this Guardian";
    const accept = status === "approved";
    Alert.alert(
      accept ? "Accept request" : "Reject request",
      accept ? "Allow " + who + " to see your location?" : "Decline the request from " + who + "?",
      [
        { text: "Cancel", style: "cancel" },
        { text: accept ? "Accept" : "Reject", onPress: () => answer(invite.id, status) },
      ]
    );
  };

  if (invites.length === 0) return null;

  return (
    <View style={s.wrap}>
      <Text style={s.heading}>Guardian requests ({invites.length})</Text>
      {invites.map((invite) => (
        <View key={invite.id} style={s.card}>
          <Text style={s.name}>{invite.name || invite.email || "Guardian"}</Text>
          {invite.name && invite.email ? <Text style={s.email}>{invite.email}</Text> : null}
          <View style={s.row}>
            <Pressable style={[s.button, s.accept]} disabled={busyId === invite.id} onPress={() => confirm(invite, "approved")}>
              <Text style={s.acceptText}>Accept</Text>
            </Pressable>
            <Pressable style={[s.button, s.reject]} disabled={busyId === invite.id} onPress={() => confirm(invite, "rejected")}>
              <Text style={s.rejectText}>Reject</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 8 },
  heading: { fontSize: 18, fontWeight: "700", color: "#0F172A", marginBottom: 12 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E8F0", padding: 16, marginBottom: 12 },
  name: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  email: { color: "#64748B", marginTop: 2 },
  row: { flexDirection: "row", gap: 10, marginTop: 12 },
  button: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  accept: { backgroundColor: "#0F766E" },
  reject: { backgroundColor: "#FEE2E2" },
  acceptText: { color: "#FFFFFF", fontWeight: "700" },
  rejectText: { color: "#B91C1C", fontWeight: "700" },
});
