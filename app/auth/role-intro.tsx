import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import OnboardingButton from "@/components/onboarding/OnboardingButton";

const INK = "#0F172A";
const MUTED = "#475569";

const ROLES = [
  {
    role: "Guardian",
    emoji: "👨‍👩‍👧",
    tagline: "I look after someone",
    accent: "#1D4ED8",
    soft: "#E8EFFF",
    points: ["See them on a map", "Set safe zones", "Get help alerts"],
  },
  {
    role: "User",
    emoji: "🧓",
    tagline: "I want to stay safe",
    accent: "#15803D",
    soft: "#E5F5EB",
    points: ["Find your way home", "Ask for help", "Share your location"],
  },
];

export default function RoleIntro() {
  const router = useRouter();

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <Text style={s.shield}>🛡️</Text>
          <Text style={s.title}>Which one are you?</Text>
          <Text style={s.lead}>One family, two kinds of accounts.</Text>
        </View>

        <View style={s.row}>
          {ROLES.map((r) => (
            <View key={r.role} style={[s.card, { backgroundColor: r.soft }]}>
              <View style={[s.icon, { backgroundColor: r.accent }]}>
                <Text style={s.iconEmoji}>{r.emoji}</Text>
              </View>
              <Text style={[s.role, { color: r.accent }]}>{r.role}</Text>
              <Text style={s.tagline}>{r.tagline}</Text>
              <View style={s.points}>
                {r.points.map((p) => (
                  <View key={p} style={s.pointRow}>
                    <Text style={[s.check, { color: r.accent }]}>✓</Text>
                    <Text style={s.pointText}>{p}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [s.demo, pressed && s.pressed]}
          onPress={() => router.push("/auth/how-it-works")}
        >
          <Text style={s.demoText}>▶  See how it works</Text>
        </Pressable>
        <OnboardingButton title="Continue" onPress={() => router.push("/auth/get-started")} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 16 },

  hero: { alignItems: "center", marginBottom: 24 },
  shield: { fontSize: 52, marginBottom: 8 },
  title: { fontSize: 30, fontWeight: "800", color: INK, textAlign: "center" },
  lead: { fontSize: 17, color: MUTED, textAlign: "center", marginTop: 6 },

  row: { flexDirection: "row", gap: 12 },
  card: { flex: 1, borderRadius: 24, padding: 14, alignItems: "center" },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  iconEmoji: { fontSize: 30 },
  role: { fontSize: 22, fontWeight: "800" },
  tagline: { fontSize: 15, lineHeight: 20, color: INK, textAlign: "center", marginTop: 4 },
  points: { alignSelf: "stretch", marginTop: 16, gap: 10 },
  pointRow: { flexDirection: "row", gap: 6 },
  check: { fontSize: 15, lineHeight: 21, fontWeight: "800" },
  pointText: { flex: 1, fontSize: 15, lineHeight: 21, color: INK },

  footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 12 },
  demo: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: INK,
    alignItems: "center",
    justifyContent: "center",
  },
  demoText: { fontSize: 17, fontWeight: "700", color: INK },
  pressed: { opacity: 0.6 },
});
