import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import * as MediaLibrary from "expo-media-library";
import { captureRef } from "react-native-view-shot";
import { supabase } from "@/supabase/supabase";
import { resolveNextRoute, signOutToStart } from "@/lib/authGate";
import { useLinkWatcher } from "@/lib/guardianLink";
import { useGuardianQr } from "@/hooks/useGuardianQr";
import OnboardingButton from "@/components/onboarding/OnboardingButton";
import { useKeyboardScroll } from "@/hooks/useKeyboardScroll";

const GUARDIAN = "#1D4ED8";
const GUARDIAN_SOFT = "#EAF1FF";
const INK = "#0F172A";
const MUTED = "#475569";

type Incoming = { id: string; name: string | null; email: string | null };
type Notice = { kind: "ok" | "error"; text: string };

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** Guardian: show the QR, invite by email, answer requests, wait for a connection. */
export default function GuardianQr() {
  const router = useRouter();
  const { scrollRef, keyboardHeight, onInputLayout } = useKeyboardScroll();
  const qrRef = useRef<View>(null);
  const navigatedRef = useRef(false);

  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const { qrData, validUntil, qrError } = useGuardianQr();

  const refresh = useCallback(async () => {
    if (navigatedRef.current) return;
    try {
      const route = await resolveNextRoute();
      if (route === "/(tabs)") {
        navigatedRef.current = true;
        router.replace("/(tabs)");
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("help_app_guardian_links")
        .select(
          `id, user_id, requested_by,
           help_app_profiles!help_app_guardian_links_user_id_fkey ( name, email )`
        )
        .eq("guardian_id", user.id)
        .eq("status", "pending");
      if (error) throw error;

      const rows = ((data as any[]) ?? [])
        .filter((r) => r.requested_by && r.requested_by === r.user_id)
        .map((r) => {
          const p = Array.isArray(r.help_app_profiles) ? r.help_app_profiles[0] : r.help_app_profiles;
          return { id: r.id as string, name: p?.name ?? null, email: p?.email ?? null };
        });
      setIncoming(rows);
    } catch (e) {
      console.error("guardian-qr refresh error:", e);
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useLinkWatcher("guardian", refresh);

  const saveQr = async () => {
    if (!qrData) {
      setNotice({ kind: "error", text: "Your QR code is not ready yet. Please wait a moment." });
      return;
    }
    try {
      setSaving(true);
      setNotice(null);
      const permission = await MediaLibrary.requestPermissionsAsync();
      if (!permission.granted) {
        setNotice({ kind: "error", text: "Please allow photo access so the QR picture can be saved." });
        return;
      }
      const uri = await captureRef(qrRef, { format: "png", quality: 1 });
      await MediaLibrary.saveToLibraryAsync(uri);
      setNotice({ kind: "ok", text: "Saved! Look for the QR picture in your gallery." });
    } catch {
      setNotice({ kind: "error", text: "Could not save the QR picture. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const sendInvite = async () => {
    const cleanEmail = email.trim().toLowerCase();
    setNotice(null);
    if (!cleanEmail) {
      setNotice({ kind: "error", text: "Please type your family member's email." });
      return;
    }
    if (!isValidEmail(cleanEmail) || cleanEmail.length > 254) {
      setNotice({ kind: "error", text: "That email does not look right. Please check it." });
      return;
    }

    setSending(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setNotice({ kind: "error", text: "Please log in again." });
        return;
      }
      if (user.email?.toLowerCase() === cleanEmail) {
        setNotice({ kind: "error", text: "That is your own email. Enter your family member's email." });
        return;
      }

      const escaped = cleanEmail.replace(/[\\%_]/g, "\\$&");
      const { data: found, error: lookupError } = await supabase
        .rpc("help_app_find_by_email", { p_email: escaped });
      if (lookupError) throw lookupError;

      if (!found || found.length === 0) {
        setNotice({
          kind: "error",
          text: "No account found with that email. Ask them to sign up and choose “User” first.",
        });
        return;
      }
      const target = found[0] as { id: string; role: string | null };
      if (target.role && target.role !== "user") {
        setNotice({ kind: "error", text: "That account is a Guardian account. Only a “User” account can be protected." });
        return;
      }

      const { data: existingRows, error: checkError } = await supabase
        .from("help_app_guardian_links")
        .select("id, status, requested_by")
        .eq("guardian_id", user.id)
        .eq("user_id", target.id)
        .limit(1);
      if (checkError) throw checkError;

      const existing = existingRows?.[0] as { id: string; status: string; requested_by: string | null } | undefined;

      if (existing) {
        if (existing.status === "approved") {
          setNotice({ kind: "ok", text: "You are already connected with this person." });
          return;
        }
        if (existing.status === "pending") {
          setNotice({
            kind: "ok",
            text:
              existing.requested_by === target.id
                ? "This person already asked to connect. Please accept them in the list below."
                : "An invite to this person is already waiting for them to accept.",
          });
          return;
        }
        const { data: updated, error: updError } = await supabase
          .from("help_app_guardian_links")
          .update({ status: "pending", requested_by: null })
          .eq("id", existing.id)
          .select("id");
        if (updError || !updated || updated.length === 0) throw updError ?? new Error("not-updated");
      } else {
        const { error: insertError } = await supabase.from("help_app_guardian_links").insert({
          guardian_id: user.id,
          user_id: target.id,
          status: "pending",
        });
        if (insertError) {
          if (insertError.code === "23505") {
            setNotice({ kind: "ok", text: "An invite for this person already exists." });
            return;
          }
          throw insertError;
        }
      }

      setEmail("");
      setNotice({
        kind: "ok",
        text: `Invite sent to ${cleanEmail}. When they accept it, you will enter the app automatically.`,
      });
    } catch (e) {
      console.error("sendInvite error:", e);
      setNotice({ kind: "error", text: "Something went wrong. Please try again." });
    } finally {
      setSending(false);
    }
  };

  const answer = async (id: string, status: "approved" | "rejected") => {
    try {
      setBusyId(id);
      setNotice(null);
      const { data, error } = await supabase
        .from("help_app_guardian_links")
        .update({ status })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("not-updated");
      await refresh();
    } catch {
      setNotice({ kind: "error", text: "Could not save your answer. Please try again." });
    } finally {
      setBusyId(null);
    }
  };

  const checkNow = async () => {
    setChecking(true);
    setNotice(null);
    await refresh();
    if (!navigatedRef.current) setNotice({ kind: "ok", text: "Not connected yet. We will continue automatically." });
    setChecking(false);
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[s.scroll, keyboardHeight > 0 && { paddingBottom: keyboardHeight + 28 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.hero}>
          <Text style={s.title}>Connect with your family member</Text>
          <Text style={s.lead}>They open the app, choose “User”, and scan this code.</Text>
        </View>

        <View style={s.qrCard}>
          <View ref={qrRef} collapsable={false} style={s.qrCapture}>
            {qrData ? <QRCode value={qrData} size={190} /> : <ActivityIndicator size="large" color={GUARDIAN} />}
            <Text style={s.qrLabel}>Guardian QR code</Text>
            {validUntil ? <Text style={s.qrValid}>Valid until {validUntil}</Text> : null}
            {qrError ? <Text style={s.qrValid}>Could not load the QR code. Check your internet.</Text> : null}
          </View>
          <OnboardingButton title="Save QR to my gallery" variant="secondary" onPress={saveQr} loading={saving} disabled={!qrData} />
        </View>

        <View style={s.dividerRow}>
          <View style={s.dividerLine} />
          <Text style={s.dividerText}>OR INVITE BY EMAIL</Text>
          <View style={s.dividerLine} />
        </View>

        <TextInput
          placeholder="Family member's email"
          placeholderTextColor="#94A3B8"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="send"
          onSubmitEditing={sendInvite}
          onLayout={onInputLayout}
          style={s.input}
        />
        <OnboardingButton
          title="Send invite"
          onPress={sendInvite}
          loading={sending}
          disabled={email.trim().length === 0 || sending}
        />

        {notice && (
          <View style={[s.banner, notice.kind === "ok" ? s.bannerOk : s.bannerError]} accessibilityLiveRegion="polite">
            <Text style={s.bannerText}>{notice.text}</Text>
          </View>
        )}

        {incoming.length > 0 && (
          <>
            <Text style={s.sectionLabel}>THESE PEOPLE WANT TO CONNECT WITH YOU</Text>
            {incoming.map((r) => (
              <View key={r.id} style={s.reqCard}>
                <Text style={s.reqName}>{r.name || "Someone"}</Text>
                {r.email ? <Text style={s.reqEmail}>{r.email}</Text> : null}
                <OnboardingButton
                  title="Accept"
                  onPress={() => answer(r.id, "approved")}
                  loading={busyId === r.id}
                  accessibilityLabel={`Accept request from ${r.name || "this person"}`}
                />
                <OnboardingButton
                  title="Decline"
                  variant="secondary"
                  onPress={() => answer(r.id, "rejected")}
                  disabled={busyId === r.id}
                  accessibilityLabel={`Decline request from ${r.name || "this person"}`}
                />
              </View>
            ))}
          </>
        )}

        <View style={s.waiting}>
          <ActivityIndicator color={GUARDIAN} />
          <Text style={s.waitingText}>Waiting for your family member to connect…</Text>
        </View>

        <OnboardingButton title="I have connected, check now" variant="link" onPress={checkNow} loading={checking} />
        <OnboardingButton title="Log out" variant="link" onPress={() => signOutToStart(router)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { padding: 20, paddingBottom: 28 },

  hero: { alignItems: "center", marginBottom: 14 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "800", color: INK, textAlign: "center", marginBottom: 4 },
  lead: { fontSize: 16, lineHeight: 23, color: MUTED, textAlign: "center" },

  qrCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: GUARDIAN,
    padding: 14,
    alignItems: "stretch",
  },
  qrCapture: { alignItems: "center", backgroundColor: "#FFFFFF", paddingVertical: 12 },
  qrValid: { marginTop: 4, fontSize: 14, color: MUTED, textAlign: "center" },
  qrLabel: { marginTop: 8, fontSize: 15, fontWeight: "700", color: GUARDIAN },

  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#CBD5E1" },
  dividerText: { marginHorizontal: 10, fontSize: 13, fontWeight: "700", letterSpacing: 1.2, color: MUTED },

  input: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 17,
    color: INK,
  },

  banner: { borderRadius: 14, padding: 14, marginTop: 14 },
  bannerOk: { backgroundColor: "#E8F6EE" },
  bannerError: { backgroundColor: "#FDECEC" },
  bannerText: { fontSize: 16, lineHeight: 23, color: INK },

  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: MUTED,
    marginTop: 20,
    marginBottom: 10,
    marginLeft: 4,
  },
  reqCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 2,
    borderColor: GUARDIAN_SOFT,
    padding: 16,
    marginBottom: 12,
  },
  reqName: { fontSize: 20, fontWeight: "800", color: INK },
  reqEmail: { fontSize: 16, color: MUTED, marginBottom: 6 },

  waiting: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 20 },
  waitingText: { fontSize: 15, color: MUTED },
});