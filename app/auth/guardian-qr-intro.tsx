import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import OnboardingButton from "@/components/onboarding/OnboardingButton";
import { signOutToStart } from "@/lib/authGate";

const GUARDIAN = "#1D4ED8";
const GUARDIAN_SOFT = "#EAF1FF";
const INK = "#0F172A";
const MUTED = "#475569";

const STEPS = [
  "You will see your own QR code on the next screen.",
  "Show it to your family member. They choose “User” and scan it.",
  "Not together? Tap “Save QR” and send them the picture.",
  "When they connect, you enter the app automatically.",
];

/** Guardian step 1 of 2: explains what the QR screen is for. */
export default function GuardianQrIntro() {
  const router = useRouter();

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.scroll} bounces={false} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.pill}>
            <Text style={s.pillText}>STEP 1 OF 2</Text>
          </View>
          <View style={s.badge}>
            <Text style={s.badgeEmoji}>🔗</Text>
          </View>
          <Text style={s.title}>Connect with your family member</Text>
          <Text style={s.lead}>
            You can start using the app once you are connected to the person you want to protect.
          </Text>
        </View>

        <View style={s.card}>
          {STEPS.map((text, i) => (
            <View key={text} style={s.row}>
              <View style={s.rail}>
                <View style={s.num}>
                  <Text style={s.numText}>{i + 1}</Text>
                </View>
                {i < STEPS.length - 1 && <View style={s.line} />}
              </View>
              <Text style={[s.stepText, i < STEPS.length - 1 && s.stepTextGap]}>{text}</Text>
            </View>
          ))}
        </View>

        <View style={s.footer}>
          <OnboardingButton title="Next" onPress={() => router.push("/auth/guardian-qr")} />
          <OnboardingButton title="Log out" variant="link" onPress={() => signOutToStart(router)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { flexGrow: 1, padding: 20, paddingBottom: 12 },

  hero: { alignItems: "center", marginBottom: 18 },
  pill: {
    backgroundColor: GUARDIAN_SOFT,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 14,
  },
  pillText: { color: GUARDIAN, fontSize: 13, fontWeight: "800", letterSpacing: 1.2 },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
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
  badgeEmoji: { fontSize: 36 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "800", color: INK, textAlign: "center", marginBottom: 6 },
  lead: { fontSize: 16, lineHeight: 23, color: MUTED, textAlign: "center" },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: GUARDIAN,
    padding: 16,
  },
  row: { flexDirection: "row" },
  rail: { alignItems: "center", marginRight: 14 },
  num: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: GUARDIAN,
    alignItems: "center",
    justifyContent: "center",
  },
  numText: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  line: { flex: 1, width: 2, backgroundColor: "#BFD1FA", marginVertical: 4 },
  stepText: { flex: 1, fontSize: 17, lineHeight: 24, color: INK, paddingTop: 4 },
  stepTextGap: { paddingBottom: 16 },

  footer: { marginTop: "auto", paddingTop: 16 },
});