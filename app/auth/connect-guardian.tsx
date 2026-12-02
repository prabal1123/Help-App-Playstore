import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "@/supabase/supabase";
import { resolveNextRoute, signOutToStart } from "@/lib/authGate";
import { connectViaQr, LinkError, readQrFromImage, requestViaEmail, useLinkWatcher } from "@/lib/guardianLink";
import OnboardingButton from "@/components/onboarding/OnboardingButton";

const USER = "#15803D";
const USER_SOFT = "#E8F6EE";
const INK = "#0F172A";
const MUTED = "#475569";

type Invite = { id: string; name: string | null; email: string | null };
type Notice = { kind: "ok" | "error" | "info"; text: string };

/** User gate: connect to a Guardian by camera, gallery picture, or email. */
export default function ConnectGuardian() {
  const router = useRouter();
  const navigatedRef = useRef(false);

  const [invites, setInvites] = useState<Invite[]>([]);
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"gallery" | "email" | string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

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
          `id, requested_by,
           help_app_profiles!help_app_guardian_links_guardian_id_fkey ( name, email )`
        )
        .eq("user_id", user.id)
        .eq("status", "pending");
      if (error) throw error;

      const rows = ((data as any[]) ?? [])
        .filter((r) => r.requested_by !== user.id)
        .map((r) => {
          const p = Array.isArray(r.help_app_profiles) ? r.help_app_profiles[0] : r.help_app_profiles;
          return { id: r.id as string, name: p?.name ?? null, email: p?.email ?? null };
        });
      setInvites(rows);
    } catch (e) {
      console.error("connect-guardian refresh error:", e);
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useLinkWatcher("user", refresh);

  const fail = (e: unknown) =>
    setNotice({
      kind: "error",
      text: e instanceof LinkError ? e.message : "Something went wrong. Please try again.",
    });

  const pickFromGallery = async () => {
    try {
      setBusy("gallery");
      setNotice(null);
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setNotice({ kind: "error", text: "Please allow photo access so we can read the QR picture." });
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (picked.canceled) return;

      const raw = await readQrFromImage(picked.assets[0].uri);
      const result = await connectViaQr(raw);
      setNotice({ kind: "ok", text: "Connected! Taking you in…" });
      if (result.kind === "connected" || result.kind === "already") await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const sendEmail = async () => {
    try {
      setBusy("email");
      setNotice(null);
      const result = await requestViaEmail(email);
      if (result.kind === "connected" || result.kind === "already") {
        setNotice({ kind: "ok", text: "Connected! Taking you in…" });
        await refresh();
        return;
      }
      if (result.kind === "requested" || result.kind === "already_requested") {
        setSentTo(result.email);
        setShowEmail(false);
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const answerInvite = async (id: string, status: "approved" | "rejected") => {
    try {
      setBusy(id);
      setNotice(null);
      const { data, error } = await supabase
        .from("help_app_guardian_links")
        .update({ status })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("not-updated");
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.hero}>
            <View style={s.badge}>
              <Text style={s.badgeEmoji}>🤝</Text>
            </View>
            <Text style={s.title}>Connect to your Guardian</Text>
            <Text style={s.lead}>
              Your Guardian is the family member who looks after you. Choose the easiest way to connect.
            </Text>
          </View>

          {invites.length > 0 && (
            <>
              <Text style={s.sectionLabel}>WAITING FOR YOUR ANSWER</Text>
              {invites.map((i) => (
                <View key={i.id} style={s.inviteCard}>
                  <Text style={s.inviteTitle}>{i.name || "Someone"} wants to be your Guardian</Text>
                  {i.email ? <Text style={s.inviteEmail}>{i.email}</Text> : null}
                  <OnboardingButton
                    title="Accept"
                    onPress={() => answerInvite(i.id, "approved")}
                    loading={busy === i.id}
                    accessibilityLabel={`Accept ${i.name || "this person"} as my Guardian`}
                  />
                  <OnboardingButton
                    title="No, thanks"
                    variant="secondary"
                    onPress={() => answerInvite(i.id, "rejected")}
                    disabled={busy === i.id}
                  />
                </View>
              ))}
            </>
          )}

          <Text style={s.sectionLabel}>CHOOSE A WAY TO CONNECT</Text>

          <Option
            emoji="📷"
            title="Scan their QR code"
            text="Point your camera at the QR code on your Guardian's phone."
            onPress={() => router.push("/auth/scan-qr")}
          />
          <Option
            emoji="🖼️"
            title="Use a saved QR picture"
            text="Choose the QR picture your Guardian sent you."
            onPress={pickFromGallery}
            disabled={busy === "gallery"}
          />
          <Option
            emoji="✉️"
            title="Use their email"
            text="Type your Guardian's email. We send them a request."
            onPress={() => {
              setShowEmail((v) => !v);
              setNotice(null);
            }}
          />

          {showEmail && (
            <View style={s.emailCard}>
              <Text style={s.emailLabel}>Your Guardian's email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="guardian@example.com"
                placeholderTextColor="#94A3B8"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                returnKeyType="send"
                onSubmitEditing={sendEmail}
                style={s.input}
                accessibilityLabel="Your Guardian's email"
              />
              <Text style={s.hint}>Your Guardian must already have an account in this app.</Text>
              <OnboardingButton
                title="Send request"
                onPress={sendEmail}
                loading={busy === "email"}
                disabled={email.trim().length === 0}
              />
            </View>
          )}

          {sentTo && (
            <View style={[s.banner, s.bannerOk]} accessibilityLiveRegion="polite">
              <Text style={s.bannerText}>
                ✅ Request sent to {sentTo}.{"\n"}Waiting for your Guardian to accept. You can keep this screen open.
                We will continue by ourselves.
              </Text>
            </View>
          )}

          {notice && (
            <View
              style={[
                s.banner,
                notice.kind === "ok" ? s.bannerOk : notice.kind === "error" ? s.bannerError : s.bannerInfo,
              ]}
              accessibilityLiveRegion="polite"
            >
              <Text style={s.bannerText}>{notice.text}</Text>
            </View>
          )}

          <OnboardingButton title="Log out" variant="link" onPress={() => signOutToStart(router)} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Option({
  emoji,
  title,
  text,
  onPress,
  disabled,
}: {
  emoji: string;
  title: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${text}`}
      style={({ pressed }) => [s.option, { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}
    >
      <View style={s.optionIcon}>
        <Text style={s.optionEmoji}>{emoji}</Text>
      </View>
      <View style={s.optionBody}>
        <Text style={s.optionTitle}>{title}</Text>
        <Text style={s.optionText}>{text}</Text>
      </View>
      <Text style={s.chevron}>›</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { padding: 20, paddingBottom: 28 },

  hero: { alignItems: "center", marginBottom: 18 },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  badgeEmoji: { fontSize: 38 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "800", color: INK, textAlign: "center", marginBottom: 6 },
  lead: { fontSize: 17, lineHeight: 24, color: MUTED, textAlign: "center" },

  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: MUTED,
    marginBottom: 10,
    marginLeft: 4,
  },

  option: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: USER,
    padding: 14,
    marginBottom: 12,
  },
  optionIcon: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: USER_SOFT,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  optionEmoji: { fontSize: 28 },
  optionBody: { flex: 1 },
  optionTitle: { fontSize: 19, fontWeight: "800", color: INK, marginBottom: 2 },
  optionText: { fontSize: 15, lineHeight: 21, color: MUTED },
  chevron: { fontSize: 32, color: USER, marginLeft: 8, fontWeight: "300" },

  emailCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: USER_SOFT,
    padding: 16,
    marginBottom: 12,
  },
  emailLabel: { fontSize: 16, fontWeight: "700", color: INK, marginBottom: 8 },
  input: {
    backgroundColor: "#F6F8FB",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    color: INK,
  },
  hint: { fontSize: 14, lineHeight: 20, color: MUTED, marginTop: 8 },

  inviteCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: USER,
    padding: 16,
    marginBottom: 16,
  },
  inviteTitle: { fontSize: 19, lineHeight: 25, fontWeight: "800", color: INK },
  inviteEmail: { fontSize: 15, color: MUTED, marginTop: 2, marginBottom: 6 },

  banner: { borderRadius: 14, padding: 14, marginBottom: 12 },
  bannerOk: { backgroundColor: USER_SOFT },
  bannerError: { backgroundColor: "#FDECEC" },
  bannerInfo: { backgroundColor: "#EAF1FF" },
  bannerText: { fontSize: 16, lineHeight: 23, color: INK },
});