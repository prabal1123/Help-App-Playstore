import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const KEY = "HOW_IT_WORKS_SEEN";
type Role = "user" | "guardian";

function Target({ on, onPress, style, children }: { on: boolean; onPress: () => void; style?: any; children: ReactNode }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, on ? 1.04 : 1] });
  return (
    <Animated.View style={[{ transform: [{ scale }], opacity: on ? 1 : 0.35 }, style?.flex ? { flex: 1 } : null]}>
      <Pressable disabled={!on} onPress={onPress} accessibilityRole="button" style={[style, on && s.ring]}>
        {children}
      </Pressable>
      {on && (
        <Animated.Text pointerEvents="none" style={[s.finger, { transform: [{ translateY: pulse.interpolate({ inputRange: [0, 1], outputRange: [8, -4] }) }] }]}>
          👆
        </Animated.Text>
      )}
    </Animated.View>
  );
}

export default function AppPreview() {
  const router = useRouter();
  const { replay } = useLocalSearchParams();
  const [step, setStep] = useState<number | null>(null);
  const [role, setRole] = useState<Role>("user");

  const finish = async () => {
    await AsyncStorage.setItem(KEY, "1").catch(() => {});
    router.replace("/auth/role-intro" as any);
  };

  useEffect(() => {
    if (replay) return setStep(0);
    AsyncStorage.getItem(KEY)
      .then((seen) => (seen ? router.replace("/auth/role-intro" as any) : setStep(0)))
      .catch(() => setStep(0));
  }, []);

  if (step === null) return null;
  const guardian = role === "guardian";
  const hints = [
    "Tap the account type you want to try.",
    "Now tap Continue.",
    guardian ? "Tap Locate User to see where they are." : "Tap Take Me Home to get directions home.",
    guardian ? "Tap Call User to phone them." : "In an emergency, tap SOS.",
    guardian ? "This is a preview, so no call is made." : "This is a preview, so no one is called.",
  ];
  const next = () => setStep(step + 1);

  return (
    <View style={{ flex: 1, backgroundColor: step < 2 ? "#F3F4F6" : "#e2eeee" }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={s.top}>
          <Text style={s.badge}>PREVIEW</Text>
          <Pressable onPress={finish} accessibilityRole="button" hitSlop={12}>
            <Text style={s.skip}>Skip</Text>
          </Pressable>
        </View>

        {step < 2 ? (
          <View style={s.center}>
            <View style={s.iconBox}><Text style={{ fontSize: 28 }}>🛡️</Text></View>
            <Text style={s.title}>Welcome</Text>
            <Text style={s.subtitle}>How would you like to use this app?</Text>
            {(["guardian", "user"] as Role[]).map((r) => {
              const active = step === 1 && role === r;
              return (
                <Target key={r} on={step === 0} style={[s.card, active && s.cardActive]}
                  onPress={() => { setRole(r); setStep(1); }}>
                  <View style={s.cardIcon}><Text style={{ fontSize: 22 }}>{r === "guardian" ? "👤" : "🧑"}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.cardTitle, active && { color: "#fff" }]}>{r === "guardian" ? "I am a Guardian" : "I am a User"}</Text>
                    <Text style={[s.cardSub, active && { color: "#E5E7EB" }]}>
                      {r === "guardian" ? "I want to protect someone I care about" : "I want help staying safe and connected"}
                    </Text>
                  </View>
                </Target>
              );
            })}
            <Target on={step === 1} onPress={next} style={s.button}>
              <Text style={s.buttonText}>Continue</Text>
            </Target>
          </View>
        ) : (
          <View style={s.home}>
            <Text style={s.appName}>Home Assist</Text>
            <Text style={s.tagline}>Your trusted companion for home & emergency services</Text>
            <View style={{ width: "100%", marginTop: 50 }}>
              <Target on={step === 2} onPress={next} style={s.big}>
                <Text style={{ fontSize: 20, marginBottom: 6 }}>{guardian ? "📍" : "🏠"}</Text>
                <Text style={s.bigText}>{guardian ? "Locate User" : "Take Me Home"}</Text>
              </Target>
            </View>
            <View style={{ width: "100%", marginTop: 14 }}>
              <Target on={step === 3} onPress={next} style={s.sos}>
                <Text style={{ fontSize: 18 }}>📞</Text>
                <Text style={s.sosText}>{guardian ? "Call User" : "SOS"}</Text>
              </Target>
            </View>
          </View>
        )}

        <View style={s.hint} accessibilityLiveRegion="polite">
          <Text style={s.hintText}>{hints[step]}</Text>
          {step === 4 && (
            <Pressable onPress={finish} accessibilityRole="button" style={s.done}>
              <Text style={s.buttonText}>Get started</Text>
            </Pressable>
          )}
        </View>

        {step >= 2 && (
          <View style={s.tabs}>
            {["Home", "Navigate", "Guardian", "Profile"].map((t, i) => (
              <Text key={t} style={[s.tab, i === 0 && s.tabActive]}>{t}</Text>
            ))}
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 8 },
  badge: { fontSize: 12, fontWeight: "700", color: "#6B7280", letterSpacing: 1 },
  skip: { fontSize: 16, color: "#2B3F77", fontWeight: "600" },
  center: { flex: 1, padding: 20, justifyContent: "center" },
  iconBox: { alignSelf: "center", backgroundColor: "#E5E7EB", padding: 20, borderRadius: 20, marginBottom: 20 },
  title: { fontSize: 30, fontWeight: "700", textAlign: "center", color: "#111827" },
  subtitle: { textAlign: "center", color: "#6B7280", fontSize: 16, marginBottom: 30 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", padding: 16, borderRadius: 20, borderWidth: 1, borderColor: "#E5E7EB", marginBottom: 16 },
  cardActive: { backgroundColor: "#2B3F77", borderColor: "#2B3F77" },
  cardIcon: { backgroundColor: "#E5E7EB", padding: 14, borderRadius: 14, marginRight: 14 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  cardSub: { fontSize: 13, color: "#6B7280", marginTop: 4 },
  button: { marginTop: 10, backgroundColor: "#2B3F77", padding: 16, borderRadius: 20, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  home: { flex: 1, paddingHorizontal: 20, alignItems: "center", paddingTop: 30 },
  appName: { fontSize: 36, fontWeight: "700", color: "#0f2f2f" },
  tagline: { marginTop: 10, fontSize: 16, color: "#3e6b6b", textAlign: "center" },
  big: { backgroundColor: "#0f766e", paddingVertical: 42, borderRadius: 28, alignItems: "center" },
  bigText: { color: "white", fontSize: 32, fontWeight: "700" },
  sos: { backgroundColor: "#dc2626", paddingVertical: 22, borderRadius: 22, alignItems: "center", gap: 4 },
  sosText: { color: "white", fontSize: 15, fontWeight: "600" },
  ring: { borderWidth: 3, borderColor: "#f59e0b" },
  finger: { position: "absolute", right: 24, bottom: -12, fontSize: 34 },
  hint: { margin: 16, padding: 16, borderRadius: 16, backgroundColor: "#111827" },
  hintText: { color: "#fff", fontSize: 16, textAlign: "center" },
  done: { marginTop: 12, backgroundColor: "#2B3F77", padding: 14, borderRadius: 14, alignItems: "center" },
  tabs: { flexDirection: "row", backgroundColor: "#fff", paddingVertical: 14 },
  tab: { flex: 1, textAlign: "center", fontSize: 12, color: "#6B7280" },
  tabActive: { color: "#0f766e", fontWeight: "700" },
});
