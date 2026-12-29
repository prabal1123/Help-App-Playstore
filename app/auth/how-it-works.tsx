import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS } from "@/styles/colors";

const KEY = "HOW_IT_WORKS_SEEN";
const BLUE = "#1D4ED8";
const TEAL = "#0f766e";

const STEPS = [
  { id: "gIntro", part: "G", hint: "" },
  { id: "qr", part: "G", hint: "This is your QR code. Tap it to show it to your family member." },
  { id: "gConnected", part: "G", hint: "They scanned your code. Tap Continue." },
  { id: "gHome", part: "G", hint: "This is your home screen. Tap Locate User." },
  { id: "live", part: "G", hint: "The green dot is your User. Now tap the Guardian tab below." },
  { id: "zones", part: "G", hint: "A safe zone is an area they should stay in. Tap + Add Safe Zone." },
  { id: "radius", part: "G", hint: "Choose the size of the area. Tap 300m." },
  { id: "confirmZone", part: "G", hint: "The pin is the centre. Tap Confirm Safe Zone." },
  { id: "homeStart", part: "G", hint: "Safe zone saved. Now tap Set home location." },
  { id: "confirmHome", part: "G", hint: "Put the pin on their house, then tap Confirm Home Location." },
  { id: "uIntro", part: "U", hint: "" },
  { id: "scan", part: "U", hint: "Scan the Guardian's QR code. Tap the frame." },
  { id: "uConnected", part: "U", hint: "You are connected. Tap OK." },
  { id: "uHome", part: "U", hint: "This is your home screen. Tap Take Me Home." },
  { id: "navigate", part: "U", hint: "Tap Start Navigation. The real app opens Google Maps." },
  { id: "sos", part: "U", hint: "In an emergency, tap SOS." },
  { id: "sosDialog", part: "U", hint: "Choose who to call. This is a preview, so no one is called." },
  { id: "done", part: "U", hint: "" },
] as const;

type Id = (typeof STEPS)[number]["id"];

function Target({ on, onPress, style, wrap, children }: { on: boolean; onPress: () => void; style?: any; wrap?: any; children: ReactNode }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]));
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(0);
    };
  }, [on]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  return (
    <Animated.View style={[wrap, on && { zIndex: 5, transform: [{ scale }] }]}>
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

function SampleMap({ style, children }: { style?: any; children: ReactNode }) {
  return (
    <View style={[s.map, style]}>
      <View style={[s.road, { top: "25%", left: 0, right: 0, height: 14 }]} />
      <View style={[s.road, { top: "72%", left: 0, right: 0, height: 10 }]} />
      <View style={[s.road, { left: "20%", top: 0, bottom: 0, width: 12 }]} />
      <View style={[s.road, { right: "18%", top: 0, bottom: 0, width: 16 }]} />
      {children}
    </View>
  );
}

function Intro({ color, icon, title, items, button, onPress }: { color: string; icon: string; title: string; items: string[]; button: string; onPress: () => void }) {
  return (
    <View>
      <Text style={s.introIcon}>{icon}</Text>
      <Text style={[s.title, { color }]}>{title}</Text>
      <View style={s.introList}>
        {items.map((item, i) => (
          <Text key={item} style={s.introItem}>{i + 1}.  {item}</Text>
        ))}
      </View>
      <Target on onPress={onPress} style={[s.button, { backgroundColor: color }]}>
        <Text style={s.buttonText}>{button}</Text>
      </Target>
    </View>
  );
}

function Home({ guardian, at, next }: { guardian: boolean; at: Id; next: () => void }) {
  const rows = [
    ["📡", "Monitoring", "Active"],
    ["🔗", guardian ? "User" : "Guardian", "Connected"],
    ["🛡️", "Mode", guardian ? "Guardian" : "User"],
  ];
  return (
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      <Text style={s.appName}>Home Assist</Text>
      <Text style={s.tagline}>Your trusted companion for home & emergency services</Text>
      <Target on={at === "gHome" || at === "uHome"} onPress={next} wrap={{ marginTop: 28 }} style={s.big}>
        <Text style={{ fontSize: 20, marginBottom: 6 }}>{guardian ? "📍" : "🏠"}</Text>
        <Text style={s.bigText}>{guardian ? "Locate User" : "Take Me Home"}</Text>
      </Target>
      <View style={s.row}>
        <Target on={at === "sos"} onPress={next} wrap={{ flex: 1 }} style={s.sos}>
          <Text style={{ fontSize: 18 }}>📞</Text>
          <Text style={s.sosText}>{guardian ? "Call User" : "SOS"}</Text>
        </Target>
        <View style={[s.other, { flex: 1 }]}>
          <Text style={{ fontSize: 18 }}>🛠️</Text>
          <Text style={s.otherText}>Other Services</Text>
        </View>
      </View>
      <View style={s.status}>
        {rows.map(([icon, label, value]) => (
          <View key={label} style={s.statusRow}>
            <Text style={s.muted}>{icon}  {label}</Text>
            <Text style={s.pill}>{value}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Selector({ label }: { label: string }) {
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 8 }}>
      <Text style={s.selectorLabel}>{label}</Text>
      <View style={s.selector}>
        <Text style={s.selectorText}>👤 Ravi (sample)</Text>
        <Text style={s.selectorText}>▾</Text>
      </View>
    </View>
  );
}

function LiveLocation() {
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <View style={s.liveHeader}>
        <Text style={s.blackBtn}>← Back</Text>
        <Text style={s.liveTitle}>Locate User</Text>
      </View>
      <Selector label="TRACKING" />
      <SampleMap style={{ flex: 1 }}>
        <View style={s.greenDot} />
        <Text style={s.updated}>🕐 Last updated: just now</Text>
      </SampleMap>
    </View>
  );
}

function GuardianView({ at, radius, next, pickRadius }: { at: Id; radius: number; next: () => void; pickRadius: () => void }) {
  const addingZone = at === "radius" || at === "confirmZone";
  const settingHome = at === "confirmHome";
  const positioning = addingZone || settingHome;
  const zoneSaved = at === "homeStart" || settingHome;
  const size = radius === 100 ? 80 : radius === 300 ? 130 : radius === 500 ? 165 : 200;
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Text style={s.viewTitle}>Guardian View</Text>
      <Selector label="MONITORING" />
      <SampleMap style={{ flex: 1 }}>
        {addingZone && <View style={[s.circle, { width: size, height: size, borderRadius: size / 2 }]} />}
        {settingHome && <View style={[s.circle, s.homeCircle, { width: 110, height: 110, borderRadius: 55 }]} />}
        {positioning ? (
          <>
            <Text style={s.pin}>📍</Text>
            <Text style={s.banner}>Move the map to position the pin</Text>
          </>
        ) : (
          <>
            <View style={s.greenDot} />
            <View style={s.fabs}>
              <Text style={[s.fab, { backgroundColor: "#2563eb" }]}>🔒 Following</Text>
              <Text style={s.fab}>📍 Go to User</Text>
              <Text style={[s.fab, { backgroundColor: "#e67e22" }]}>🏠 Set Home</Text>
            </View>
          </>
        )}
      </SampleMap>
      <View style={s.sheet}>
        <View style={s.handle} />
        {(at === "zones" || at === "homeStart") && (
          <>
            <Target on={at === "homeStart"} onPress={next} wrap={{ marginHorizontal: 16 }} style={s.homeBtn}>
              <Text>📍 Set home location</Text>
            </Target>
            <View style={s.panel}>
              <Text style={s.panelTitle}>🔵 Safe Zones</Text>
              <Text style={s.panelSub}>{zoneSaved ? "You're notified when they leave" : "You're notified when no zones are set"}</Text>
              {zoneSaved ? (
                <Text style={s.zoneRow}>1   Zone 1 · {radius}m radius</Text>
              ) : (
                <Text style={s.empty}>No zones added yet</Text>
              )}
              <Target on={at === "zones"} onPress={next} style={s.greenBtn}>
                <Text style={s.greenBtnText}>+ Add Safe Zone</Text>
              </Target>
            </View>
          </>
        )}
        {addingZone && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>New Safe Zone</Text>
            <Text style={s.panelSub}>{radius} m radius = {radius * 2} m across</Text>
            <View style={[s.row, { marginTop: 0, marginBottom: 14, gap: 8 }]}>
              {[100, 300, 500, 1000].map((r) => (
                <Target key={r} on={at === "radius" && r === 300} onPress={pickRadius} style={[s.chip, radius === r && s.chipActive]}>
                  <Text style={[s.chipText, radius === r && { color: "#fff" }]}>{r >= 1000 ? "1km" : `${r}m`}</Text>
                </Target>
              ))}
            </View>
            <Target on={at === "confirmZone"} onPress={next} style={s.greenBtn}>
              <Text style={s.greenBtnText}>Confirm Safe Zone</Text>
            </Target>
            <Text style={s.cancel}>Cancel</Text>
          </View>
        )}
        {settingHome && (
          <View style={{ marginHorizontal: 16 }}>
            <Target on onPress={next} style={s.orangeBtn}>
              <Text style={s.greenBtnText}>✅ Confirm Home Location</Text>
            </Target>
            <Text style={s.cancel}>Cancel</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export default function AppPreview() {
  const router = useRouter();
  const { replay } = useLocalSearchParams();
  const [step, setStep] = useState<number | null>(null);
  const [radius, setRadius] = useState(100);

  const finish = async () => {
    await AsyncStorage.setItem(KEY, "1").catch(() => {});
    router.replace("/auth/role-intro" as any);
  };

  useEffect(() => {
    if (replay) return setStep(0);
    AsyncStorage.getItem(KEY)
      .then((seen: string | null) => (seen ? router.replace("/auth/role-intro" as any) : setStep(0)))
      .catch(() => setStep(0));
  }, []);

  if (step === null) return null;
  const { id, part, hint } = STEPS[step];
  const color = part === "G" ? BLUE : TEAL;
  const partSteps = STEPS.filter((x) => x.part === part);
  const position = partSteps.findIndex((x) => x.id === id) + 1;
  const next = () => setStep(Math.min(step + 1, STEPS.length - 1));
  const back = () => {
    const to = Math.max(step - 1, 0);
    if (STEPS[to].id === "radius") setRadius(100);
    setStep(to);
  };

  const center = (children: ReactNode) => (
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>{children}</ScrollView>
  );

  const screen = () => {
    switch (id) {
      case "gIntro":
        return center(
          <Intro color={BLUE} icon="🛡️" title="You are the Guardian" button="Start" onPress={next}
            items={["Connect with your family member", "See where they are", "Add a safe zone", "Set their home"]} />
        );
      case "uIntro":
        return center(
          <Intro color={TEAL} icon="🧑" title="Now the User's phone" button="Continue" onPress={next}
            items={["Connect with your Guardian", "Find your way home", "Call for help with SOS"]} />
        );
      case "qr":
        return center(
          <View>
            <Text style={s.h2}>Connect with your family member</Text>
            <Text style={s.subtitle}>They open the app, choose “User”, and scan this code.</Text>
            <Target on onPress={next} style={s.qrCard}>
              <QRCode value="PREVIEW ONLY" size={170} />
              <Text style={s.qrLabel}>Guardian QR code</Text>
            </Target>
            <Text style={s.divider}>OR INVITE BY EMAIL</Text>
            <Text style={s.input}>Family member's email</Text>
          </View>
        );
      case "gConnected":
      case "uConnected":
        return center(
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>Connected!</Text>
            <Text style={s.muted}>
              {id === "gConnected" ? "Ravi (sample) is now linked to you." : "You have been linked to your guardian successfully."}
            </Text>
            <Target on onPress={next} wrap={{ marginTop: 16 }} style={[s.button, { backgroundColor: color }]}>
              <Text style={s.buttonText}>{id === "gConnected" ? "Continue" : "OK"}</Text>
            </Target>
          </View>
        );
      case "gHome":
        return <Home guardian at={id} next={next} />;
      case "uHome":
      case "sos":
        return <Home guardian={false} at={id} next={next} />;
      case "live":
        return <LiveLocation />;
      case "zones":
      case "radius":
      case "confirmZone":
      case "homeStart":
      case "confirmHome":
        return <GuardianView at={id} radius={radius} next={next} pickRadius={() => { setRadius(300); next(); }} />;
      case "scan":
        return center(
          <View style={s.camera}>
            <Target on onPress={next} style={s.scanBox}>
              <View style={s.scanQr}><QRCode value="PREVIEW ONLY" size={130} /></View>
            </Target>
            <Text style={s.cameraText}>Point your camera at a guardian QR code</Text>
          </View>
        );
      case "navigate":
        return center(
          <View>
            <Text style={s.h2}>Take Me Home</Text>
            <SampleMap style={{ height: 240, borderRadius: 18 }}>
              <View style={s.route} />
              <View style={s.userDot} />
              <Text style={s.homePin}>🏠</Text>
            </SampleMap>
            <Text style={s.label}>📍 You → 🏠 Home · 650 m away</Text>
            <Target on onPress={next} wrap={{ marginTop: 14 }} style={[s.button, { backgroundColor: TEAL }]}>
              <Text style={s.buttonText}>🧭 Start Navigation</Text>
            </Target>
            <View style={s.alertBtn}><Text style={s.buttonText}>🚨 Alert Guardian</Text></View>
          </View>
        );
      case "sosDialog":
        return center(
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>🚨 Emergency Call</Text>
            <Text style={s.muted}>Choose who to call</Text>
            <Target on onPress={next} wrap={{ marginTop: 16 }} style={s.outline}>
              <Text style={s.outlineText}>Guardian (sample)</Text>
            </Target>
            <View style={[s.outline, { marginTop: 10 }]}><Text style={s.outlineText}>Call Emergency (112)</Text></View>
          </View>
        );
      default:
        return center(
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>✅ You're all set</Text>
            <Target on onPress={finish} wrap={{ marginTop: 16 }} style={[s.button, { backgroundColor: TEAL }]}>
              <Text style={s.buttonText}>Get started</Text>
            </Target>
          </View>
        );
    }
  };

  const tabIds: Id[] = ["gHome", "live", "zones", "radius", "confirmZone", "homeStart", "confirmHome", "uHome", "sos"];
  const activeTab = ["gHome", "uHome", "sos"].includes(id) ? "Home" : id === "live" ? "" : "Guardian";
  const tabs = part === "G" ? ["Home", "Guardian", "Profile"] : ["Home", "Navigate", "Profile"];
  const icon = (label: string, tint: string) =>
    label === "Navigate" ? (
      <Feather name="navigation" size={22} color={tint} />
    ) : (
      <Ionicons name={label === "Home" ? "home" : label === "Guardian" ? "shield" : "person"} size={22} color={tint} />
    );

  return (
    <SafeAreaView style={[s.root, { backgroundColor: color }]} edges={["top"]}>
      <View style={[s.top, { backgroundColor: color }]}>
        {step > 0 ? (
          <Pressable onPress={back} accessibilityRole="button" hitSlop={12}><Text style={s.link}>‹ Back</Text></Pressable>
        ) : <View style={{ width: 48 }} />}
        <View style={{ alignItems: "center" }}>
          <Text style={s.who}>{part === "G" ? "🛡️ GUARDIAN PHONE" : "🧑 USER PHONE"}</Text>
          <Text style={s.count}>Preview · step {position} of {partSteps.length}</Text>
        </View>
        <Pressable onPress={finish} accessibilityRole="button" hitSlop={12}><Text style={s.link}>Skip</Text></Pressable>
      </View>
      <View style={s.body}>
        {hint ? (
          <View style={s.hint} accessibilityLiveRegion="polite"><Text style={s.hintText}>{hint}</Text></View>
        ) : null}
        <View style={{ flex: 1 }}>{screen()}</View>
        {tabIds.includes(id) && (
          <View style={s.tabs}>
            {tabs.map((label) => {
              const tint = label === activeTab ? COLORS.green : "#9CA3AF";
              return (
                <Target key={label} on={id === "live" && label === "Guardian"} onPress={next} wrap={{ flex: 1 }} style={s.tab}>
                  {icon(label, tint)}
                  <Text style={[s.tabText, { color: tint }]}>{label}</Text>
                </Target>
              );
            })}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, backgroundColor: "#F3F4F6" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingVertical: 10 },
  who: { color: "#fff", fontSize: 16, fontWeight: "800", letterSpacing: 0.5 },
  count: { color: "#E5E7EB", fontSize: 12 },
  link: { color: "#fff", fontSize: 16, fontWeight: "600" },
  hint: { backgroundColor: "#111827", paddingHorizontal: 16, paddingVertical: 12 },
  hintText: { color: "#fff", fontSize: 16, textAlign: "center" },
  finger: { position: "absolute", right: 4, bottom: -14, fontSize: 30 },
  introIcon: { fontSize: 56, textAlign: "center", marginBottom: 10 },
  introList: { backgroundColor: "#fff", borderRadius: 18, padding: 18, marginVertical: 24, gap: 12 },
  introItem: { fontSize: 17, color: "#111827" },
  map: { backgroundColor: "#dcebd7", overflow: "hidden", alignItems: "center", justifyContent: "center", minHeight: 140 },
  greenDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#16a34a", borderWidth: 2, borderColor: "#fff" },
  updated: { position: "absolute", bottom: 16, color: "#fff", fontSize: 13, backgroundColor: "rgba(0,0,0,0.65)", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, overflow: "hidden" },
  liveHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  blackBtn: { backgroundColor: "#000", color: "#fff", fontWeight: "600", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, overflow: "hidden" },
  liveTitle: { fontSize: 18, fontWeight: "700", color: "#0f2f2f" },
  viewTitle: { fontSize: 20, fontWeight: "800", color: COLORS.textDark, marginHorizontal: 16, marginVertical: 6 },
  selectorLabel: { fontSize: 12, fontWeight: "600", color: "#666", marginBottom: 4 },
  selector: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#f0fdf4", borderColor: "#16a34a", borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  selectorText: { fontWeight: "700", fontSize: 16, color: "#15803d" },
  circle: { position: "absolute", backgroundColor: "rgba(59,130,246,0.2)", borderWidth: 2, borderColor: "#3b82f6" },
  homeCircle: { borderColor: "#f97316", backgroundColor: "rgba(249,115,22,0.15)" },
  pin: { fontSize: 32, marginBottom: 30 },
  banner: { position: "absolute", top: 8, color: "#fff", fontWeight: "600", fontSize: 13, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, overflow: "hidden" },
  fabs: { position: "absolute", top: 10, right: 12, gap: 8, alignItems: "flex-end" },
  fab: { backgroundColor: "#16a34a", color: "#fff", fontWeight: "700", fontSize: 13, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, overflow: "hidden" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 14, elevation: 12 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#d1d5db", marginVertical: 10 },
  homeBtn: { backgroundColor: "#fff3e0", borderColor: "#e67e22", borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  panel: { marginHorizontal: 16, marginTop: 10, padding: 14, backgroundColor: "#f9fafb", borderRadius: 16, borderWidth: 1, borderColor: "#e5e7eb" },
  panelTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  panelSub: { fontSize: 12, color: "#6b7280", marginBottom: 12 },
  empty: { fontSize: 13, color: "#9ca3af", fontStyle: "italic", textAlign: "center", marginBottom: 12 },
  zoneRow: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe", borderRadius: 12, padding: 10, marginBottom: 12, color: "#1e3a5f", fontWeight: "600" },
  greenBtn: { backgroundColor: "#16a34a", paddingVertical: 13, borderRadius: 12, alignItems: "center" },
  orangeBtn: { backgroundColor: "#e67e22", paddingVertical: 13, borderRadius: 12, alignItems: "center" },
  greenBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  cancel: { textAlign: "center", color: "#6b7280", fontWeight: "600", paddingVertical: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: "#e5e7eb" },
  chipActive: { backgroundColor: "#16a34a" },
  chipText: { fontSize: 12, fontWeight: "600", color: "#6b7280" },
  tabs: { flexDirection: "row", backgroundColor: "#fff", paddingTop: 6, paddingBottom: 12, borderTopWidth: 0.5, borderTopColor: "#E5E7EB" },
  tab: { alignItems: "center", paddingVertical: 2 },
  tabText: { fontSize: 12 },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20 },
  iconBox: { alignSelf: "center", backgroundColor: "#E5E7EB", padding: 20, borderRadius: 20, marginBottom: 20 },
  title: { fontSize: 30, fontWeight: "700", textAlign: "center", color: "#111827" },
  h2: { fontSize: 24, fontWeight: "800", textAlign: "center", color: "#0F172A", marginBottom: 6 },
  subtitle: { textAlign: "center", color: "#6B7280", fontSize: 16, marginBottom: 24 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", padding: 16, borderRadius: 20, borderWidth: 1, borderColor: "#E5E7EB" },
  cardActive: { backgroundColor: "#2B3F77", borderColor: "#2B3F77" },
  cardIcon: { fontSize: 24, marginRight: 14 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  cardSub: { fontSize: 13, color: "#6B7280", marginTop: 4 },
  button: { backgroundColor: "#2B3F77", padding: 16, borderRadius: 16, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  outline: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#2B3F77", padding: 14, borderRadius: 16, alignItems: "center" },
  outlineText: { color: "#2B3F77", fontSize: 16, fontWeight: "700" },
  ring: { borderWidth: 3, borderColor: "#f59e0b" },
  qrCard: { backgroundColor: "#fff", borderRadius: 20, borderWidth: 2, borderColor: "#1D4ED8", padding: 18, alignItems: "center" },
  qrLabel: { marginTop: 10, fontSize: 15, fontWeight: "700", color: "#1D4ED8" },
  divider: { textAlign: "center", marginVertical: 16, fontSize: 13, fontWeight: "700", letterSpacing: 1.2, color: "#475569" },
  input: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#CBD5E1", padding: 14, color: "#94A3B8" },
  camera: { backgroundColor: "#000", borderRadius: 24, paddingVertical: 60, alignItems: "center" },
  scanBox: { width: 220, height: 220, borderWidth: 3, borderColor: "#fff", borderRadius: 20, alignItems: "center", justifyContent: "center" },
  scanQr: { backgroundColor: "#fff", padding: 10 },
  cameraText: { color: "#fff", marginTop: 24, textAlign: "center", paddingHorizontal: 20 },
  dialog: { backgroundColor: "#fff", borderRadius: 20, padding: 22, elevation: 8 },
  dialogTitle: { fontSize: 20, fontWeight: "800", color: "#111827", marginBottom: 8 },
  muted: { fontSize: 13, color: "#64748b" },
  appName: { fontSize: 34, fontWeight: "700", color: "#0f2f2f", textAlign: "center" },
  tagline: { marginTop: 8, fontSize: 15, color: "#3e6b6b", textAlign: "center" },
  big: { backgroundColor: "#0f766e", paddingVertical: 34, borderRadius: 28, alignItems: "center" },
  bigText: { color: "#fff", fontSize: 30, fontWeight: "700" },
  row: { flexDirection: "row", gap: 12, marginTop: 14 },
  sos: { backgroundColor: "#dc2626", paddingVertical: 18, borderRadius: 22, alignItems: "center", gap: 4 },
  sosText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  other: { backgroundColor: "#fff", paddingVertical: 18, borderRadius: 22, alignItems: "center", gap: 4 },
  otherText: { fontSize: 15, fontWeight: "600", color: "#1e293b" },
  status: { marginTop: 20, backgroundColor: "#fff", borderRadius: 18, paddingHorizontal: 18, paddingVertical: 6 },
  statusRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10 },
  pill: { fontSize: 12, fontWeight: "600", color: "#0f6e56" },
  road: { position: "absolute", backgroundColor: "#fff" },
  route: { position: "absolute", width: 170, height: 5, backgroundColor: "#1A73E8", transform: [{ rotate: "-30deg" }] },
  userDot: { position: "absolute", left: "26%", top: 165, width: 20, height: 20, borderRadius: 10, backgroundColor: "#1A73E8", borderWidth: 2, borderColor: "#fff" },
  homePin: { position: "absolute", right: "22%", top: 60, fontSize: 30 },
  label: { fontSize: 15, fontWeight: "700", color: "#111827", marginTop: 8 },
  alertBtn: { marginTop: 14, backgroundColor: "#dc2626", padding: 16, borderRadius: 16, alignItems: "center" },
});
