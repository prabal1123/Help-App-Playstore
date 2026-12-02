// import { View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
// import { SafeAreaView } from "react-native-safe-area-context";
// import { useRouter } from "expo-router";

// export default function RoleGuideScreen() {
//   const router = useRouter();

//   return (
//     <SafeAreaView style={styles.safe}>
//       <ScrollView contentContainerStyle={styles.container}>
//         <Text style={styles.badge}>HELP APP • MERA GENIE</Text>
//         <Text style={styles.title}>Who should choose what?</Text>
//         <Text style={styles.subtitle}>
//           Pick the role that matches how you will use the app. You can keep it simple and clear.
//         </Text>

//         {/* Guardian Card */}
//         <View style={[styles.card, styles.guardianCard]}>
//           <Text style={styles.cardTag}>GUARDIAN (Family / Caretaker)</Text>
//           <Text style={styles.cardTitle}>Choose Guardian if you are...</Text>
//           <Text style={styles.bullet}>• An adult child, spouse, or family member looking after someone</Text>
//           <Text style={styles.bullet}>• Wanting to see live location and set safe zones on a map</Text>
//           <Text style={styles.bullet}>• Wanting alerts when a loved one steps outside a safe zone or needs help</Text>
//         </View>

//         {/* User Card */}
//         <View style={[styles.card, styles.userCard]}>
//           <Text style={styles.cardTag}>USER (Parent / Person Needing Help)</Text>
//           <Text style={styles.cardTitle}>Choose User if you are...</Text>
//           <Text style={styles.bullet}>• A parent or person who wants safety support while going out</Text>
//           <Text style={styles.bullet}>• Wanting live location shared with your trusted guardian</Text>
//           <Text style={styles.bullet}>• Wanting easy SOS help and one-tap "Take Me Home" directions</Text>
//         </View>

//         <Pressable
//           style={styles.nextBtn}
//           onPress={() => router.push("/auth/get-started")}
//         >
//           <Text style={styles.nextText}>Next →</Text>
//         </Pressable>
//       </ScrollView>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   safe: { flex: 1, backgroundColor: "#FBF8F3" },
//   container: { padding: 20, paddingBottom: 36 },
//   badge: { fontSize: 12, fontWeight: "700", color: "#0D3B3A", letterSpacing: 1, marginBottom: 6 },
//   title: { fontSize: 28, fontWeight: "800", color: "#111827", marginBottom: 8 },
//   subtitle: { fontSize: 15, color: "#4B5563", lineHeight: 22, marginBottom: 20 },
//   card: {
//     backgroundColor: "#FFFFFF",
//     borderRadius: 18,
//     padding: 18,
//     marginBottom: 16,
//     borderWidth: 1.5,
//   },
//   guardianCard: { borderColor: "#2B3F77" },
//   userCard: { borderColor: "#0F766E" },
//   cardTag: { fontSize: 12, fontWeight: "700", color: "#0F766E", marginBottom: 6 },
//   cardTitle: { fontSize: 18, fontWeight: "700", color: "#111827", marginBottom: 10 },
//   bullet: { fontSize: 14, color: "#374151", lineHeight: 21, marginBottom: 6 },
//   nextBtn: {
//     marginTop: 8,
//     backgroundColor: "#0F766E",
//     paddingVertical: 16,
//     borderRadius: 16,
//     alignItems: "center",
//   },
//   nextText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
// });