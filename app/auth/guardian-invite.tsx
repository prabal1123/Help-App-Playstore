import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import * as MediaLibrary from "expo-media-library";
import { captureRef } from "react-native-view-shot";
import { supabase } from "@/supabase/supabase";
import OnboardingButton from "@/components/onboarding/OnboardingButton";
import { useKeyboardScroll } from "@/hooks/useKeyboardScroll";

const GUARDIAN = "#1D4ED8";
const GUARDIAN_SOFT = "#EAF1FF";
const INK = "#0F172A";
const MUTED = "#475569";

type Notice = { kind: "ok" | "error"; text: string };

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** For a Guardian already in the app: add another person to protect. */
export default function GuardianInviteScreen() {
  const router = useRouter();
  const { scrollRef, keyboardHeight, onInputLayout } = useKeyboardScroll();
  const qrRef = useRef<View>(null);

  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [guardianId, setGuardianId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (error || !user) return;
        setGuardianId(user.id);
      } catch (err) {
        console.error("Failed to get user:", err);
      }
    })();
  }, []);

  const qrData = useMemo(
    () => (guardianId ? JSON.stringify({ type: "guardian_link", guardian_id: guardianId }) : null),
    [guardianId]
  );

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
                ? "This person already asked to connect. Please accept them from your dashboard."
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
        text: `Invite sent to ${cleanEmail}. They will see it when they open the app.`,
      });
    } catch (e) {
      console.error("sendInvite error:", e);
      setNotice({ kind: "error", text: "Something went wrong. Please try again." });
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[s.scroll, keyboardHeight > 0 && { paddingBottom: keyboardHeight + 28 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Go back">
          <Text style={s.back}>← Back</Text>
        </Pressable>

        <View style={s.hero}>
          <Text style={s.title}>Add a person to protect</Text>
          <Text style={s.lead}>Show this QR code to your family member, or invite them by email.</Text>
        </View>

        <View style={s.qrCard}>
          <View ref={qrRef} collapsable={false} style={s.qrCapture}>
            {qrData ? <QRCode value={qrData} size={190} /> : <ActivityIndicator size="large" color={GUARDIAN} />}
            <Text style={s.qrLabel}>Guardian QR code</Text>
          </View>
          <OnboardingButton title="Save QR to my gallery" variant="secondary" onPress={saveQr} loading={saving} disabled={!qrData} />
        </View>

        <View style={s.howBox}>
          <Text style={s.howTitle}>How they connect</Text>
          <Text style={s.howText}>1. They install the app and sign up as “User”.</Text>
          <Text style={s.howText}>2. They choose “Scan their QR code”.</Text>
          <Text style={s.howText}>Already using the app? Profile → Add Guardian → Scan QR.</Text>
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
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { padding: 20, paddingBottom: 28 },

  back: { fontSize: 17, color: MUTED, fontWeight: "600" },
  hero: { alignItems: "center", marginTop: 8, marginBottom: 14 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "800", color: INK, textAlign: "center", marginBottom: 4 },
  lead: { fontSize: 16, lineHeight: 23, color: MUTED, textAlign: "center" },

  qrCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: GUARDIAN,
    padding: 14,
  },
  qrCapture: { alignItems: "center", backgroundColor: "#FFFFFF", paddingVertical: 12 },
  qrLabel: { marginTop: 8, fontSize: 15, fontWeight: "700", color: GUARDIAN },

  howBox: { backgroundColor: GUARDIAN_SOFT, borderRadius: 16, padding: 14, marginTop: 14 },
  howTitle: { fontSize: 16, fontWeight: "800", color: GUARDIAN, marginBottom: 6 },
  howText: { fontSize: 15, lineHeight: 22, color: INK },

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
});