import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

const INK = "#0F172A";
const MUTED = "#55606F";
const BLUE = "#3559C7";

const ROLES = [
  {
    role: "Guardian",
    icon: "shield-checkmark",
    tagline: "I look after someone",
    color: BLUE,
    fill: "rgba(214,226,255,0.55)",
    points: [
      ["map", "See them on a map"],
      ["locate", "Set safe zones"],
      ["notifications", "Get help alerts"],
    ],
  },
  {
    role: "User",
    icon: "heart",
    tagline: "I want to stay safe",
    color: "#44805A",
    fill: "rgba(222,242,229,0.6)",
    points: [
      ["map", "Find your way home"],
      ["alert-circle", "Ask for help"],
      ["location", "Share your location"],
    ],
  },
] as const;

export default function RoleIntro() {
  const router = useRouter();

  return (
    <View style={s.background}>
      <StatusBar style="dark" />
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {router.canGoBack() && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={s.back}
              onPress={() => router.back()}
            >
              <Ionicons name="arrow-back" size={26} color={INK} />
            </Pressable>
          )}

          <Text style={s.title}>Which one{"\n"}are you?</Text>
          <Text style={s.lead}>One family, two kinds of accounts.</Text>

          <View style={s.row}>
            {ROLES.map((r) => (
              <View key={r.role} style={[s.card, { backgroundColor: r.fill }]}>
                <View style={s.icon}>
                  <Ionicons name={r.icon} size={28} color={r.color} />
                </View>
                <Text style={s.role}>{r.role}</Text>
                <Text style={s.tagline}>{r.tagline}</Text>
                {r.points.map(([icon, label]) => (
                  <View key={label} style={s.pill}>
                    <Ionicons name={icon} size={17} color={r.color} />
                    <Text style={s.pillText}>{label}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={s.footer}>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [s.button, s.demo, pressed && s.pressed]}
            onPress={() => router.push("/auth/how-it-works")}
          >
            <Ionicons name="play-circle-outline" size={22} color={BLUE} />
            <Text style={s.demoText}>See how it works</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [s.button, s.next, pressed && s.pressed]}
            onPress={() => router.push("/auth/get-started")}
          >
            <Ionicons name="sparkles" size={20} color="#FFFFFF" />
            <Text style={s.nextText}>Continue</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: "#EAF1FA",
    experimental_backgroundImage: "linear-gradient(120deg, #DFE9FC 0%, #F6F9FD 55%, #E4F4E8 100%)",
  },
  screen: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  back: { alignSelf: "flex-start", marginBottom: 20 },

  title: { fontSize: 40, lineHeight: 45, fontWeight: "800", color: INK, letterSpacing: -0.8 },
  lead: { fontSize: 17, color: MUTED, marginTop: 10, marginBottom: 24 },

  row: { flexDirection: "row", gap: 12 },
  card: {
    flex: 1,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "#FFFFFF",
    padding: 12,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
    elevation: 3,
  },
  role: { fontSize: 23, fontWeight: "800", color: INK },
  tagline: { fontSize: 14, lineHeight: 19, color: MUTED, marginTop: 4, marginBottom: 14, minHeight: 38 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 7,
    backgroundColor: "rgba(255,255,255,0.8)",
    borderRadius: 18,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginBottom: 9,
    maxWidth: "100%",
  },
  pillText: { flexShrink: 1, fontSize: 13, lineHeight: 17, color: INK },

  footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 10 },
  button: {
    minHeight: 56,
    borderRadius: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  demo: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#C9D5F2" },
  demoText: { fontSize: 17, fontWeight: "700", color: BLUE },
  next: { backgroundColor: BLUE, elevation: 4 },
  nextText: { fontSize: 18, fontWeight: "700", color: "#FFFFFF" },
  pressed: { opacity: 0.7 },
});
