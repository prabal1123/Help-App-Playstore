import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import OnboardingButton from "@/components/onboarding/OnboardingButton";

const GUARDIAN = "#1D4ED8";
const GUARDIAN_SOFT = "#EAF1FF";
const USER = "#15803D";
const USER_SOFT = "#E8F6EE";
const INK = "#0F172A";
const MUTED = "#475569";

export default function RoleIntro() {
  const router = useRouter();

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.badge}>
            <Text style={s.badgeEmoji}>🛡️</Text>
          </View>
          <Text style={s.title}>Welcome</Text>
          <Text style={s.lead}>
            This app helps families keep each other safe. First, let us explain the two kinds of accounts.
          </Text>
        </View>

        <Text style={s.sectionLabel}>WHICH ONE ARE YOU?</Text>

        <RoleCard
          accent={GUARDIAN}
          soft={GUARDIAN_SOFT}
          emoji="👨‍👩‍👧"
          role="Guardian"
          tagline="I want to look after someone I love."
          example="Example: a son or daughter looking after an older parent."
          points={[
            "See their live location on a map",
            "Set safe zones and get an alert if they go outside",
            "Get a message right away if they need help",
          ]}
        />

        <RoleCard
          accent={USER}
          soft={USER_SOFT}
          emoji="🧓"
          role="User"
          tagline="I want my family to help keep me safe."
          example="Example: an older parent, or anyone who wants a safety partner."
          points={[
            "Tap “Take Me Home” to get directions home",
            "Connect to your Guardian with a QR code or email",
            "Your Guardian is the person you connect with",
          ]}
        />

        <Text style={s.sectionLabel}>HOW IT WORKS</Text>
        <View style={s.stepsCard}>
          <Step n="1" text="The Guardian creates an account and shows a QR code." />
          <View style={s.stepDivider} />
          <Step n="2" text="The User scans the QR code, or types the Guardian's email." />
          <View style={s.stepDivider} />
          <Step n="3" text="Connected! The Guardian can now help keep the User safe." />
        </View>

        <View style={s.note}>
          <Text style={s.noteText}>
            💡 Each account has one role. Not sure which to pick? Ask the family member who is helping you.
          </Text>
        </View>

        <OnboardingButton title="Next" onPress={() => router.push("/auth/get-started")} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Step({ n, text }: { n: string; text: string }) {
  return (
    <View style={s.stepRow}>
      <View style={s.stepNum}>
        <Text style={s.stepNumText}>{n}</Text>
      </View>
      <Text style={s.stepText}>{text}</Text>
    </View>
  );
}

function RoleCard({
  accent,
  soft,
  emoji,
  role,
  tagline,
  example,
  points,
}: {
  accent: string;
  soft: string;
  emoji: string;
  role: string;
  tagline: string;
  example: string;
  points: string[];
}) {
  return (
    <View style={[s.card, { borderColor: accent }]}>
      <View style={[s.cardHeader, { backgroundColor: soft }]}>
        <View style={[s.cardIcon, { backgroundColor: accent }]}>
          <Text style={s.cardIconEmoji}>{emoji}</Text>
        </View>
        <View style={s.cardHeaderText}>
          <Text style={[s.cardRole, { color: accent }]}>{role}</Text>
          <Text style={s.cardTagline}>{tagline}</Text>
        </View>
      </View>

      <View style={s.cardBody}>
        <Text style={s.cardExample}>{example}</Text>
        {points.map((p) => (
          <View key={p} style={s.pointRow}>
            <View style={[s.check, { backgroundColor: accent }]}>
              <Text style={s.checkText}>✓</Text>
            </View>
            <Text style={s.pointText}>{p}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F6F8FB" },
  scroll: { padding: 20, paddingBottom: 36 },

  hero: { alignItems: "center", marginTop: 8, marginBottom: 24 },
  badge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  badgeEmoji: { fontSize: 44 },
  title: { fontSize: 34, fontWeight: "800", color: INK, marginBottom: 8 },
  lead: { fontSize: 18, lineHeight: 26, color: MUTED, textAlign: "center" },

  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: MUTED,
    marginBottom: 10,
    marginLeft: 4,
  },

  stepsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    marginBottom: 18,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  stepRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  stepNum: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: INK,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  stepNumText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  stepText: { flex: 1, fontSize: 17, lineHeight: 24, color: INK },
  stepDivider: { height: 1, backgroundColor: "#E2E8F0", marginVertical: 6, marginLeft: 50 },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 2,
    overflow: "hidden",
    marginBottom: 18,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", padding: 16 },
  cardIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  cardIconEmoji: { fontSize: 30 },
  cardHeaderText: { flex: 1 },
  cardRole: { fontSize: 24, fontWeight: "800", marginBottom: 2 },
  cardTagline: { fontSize: 17, lineHeight: 23, color: INK, fontWeight: "600" },
  cardBody: { padding: 16, paddingTop: 12 },
  cardExample: { fontSize: 16, lineHeight: 22, color: MUTED, fontStyle: "italic", marginBottom: 12 },

  pointRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 10 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    marginTop: 1,
  },
  checkText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  pointText: { flex: 1, fontSize: 17, lineHeight: 24, color: INK },

  note: {
    backgroundColor: "#FFF8E1",
    borderRadius: 14,
    padding: 14,
    marginBottom: 22,
  },
  noteText: { fontSize: 16, lineHeight: 23, color: "#6B4E00" },
});