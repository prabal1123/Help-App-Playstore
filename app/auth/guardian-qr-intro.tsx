// import { View, Text, Pressable, StyleSheet } from "react-native";
// import { SafeAreaView } from "react-native-safe-area-context";
// import { useRouter } from "expo-router";

// export default function GuardianQrIntroScreen() {
//   const router = useRouter();

//   return (
//     <SafeAreaView style={styles.safe}>
//       <View style={styles.container}>
//         <Text style={styles.title}>Connect With Your User</Text>
//         <Text style={styles.body}>
//           On the next screen, you will see your personal <Text style={styles.bold}>Guardian QR Code</Text>.
//         </Text>
//         <Text style={styles.body}>
//           You can <Text style={styles.bold}>show it on your screen</Text> or{" "}
//           <Text style={styles.bold}>download/save it</Text> to send to your user so they can scan or upload it.
//         </Text>
//         <Text style={styles.note}>
//           Once your connection with a user is approved, you will automatically unlock the main Guardian dashboard.
//         </Text>

//         <Pressable
//           style={styles.btn}
//           onPress={() => router.push("/auth/guardian-qr")}
//         >
//           <Text style={styles.btnText}>Show My QR Code →</Text>
//         </Pressable>
//       </View>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   safe: { flex: 1, backgroundColor: "#F9FAFB" },
//   container: { flex: 1, padding: 24, justifyContent: "center" },
//   title: { fontSize: 26, fontWeight: "800", color: "#111827", marginBottom: 14 },
//   body: { fontSize: 16, color: "#374151", lineHeight: 24, marginBottom: 14 },
//   bold: { fontWeight: "700", color: "#111827" },
//   note: {
//     fontSize: 14,
//     color: "#0F766E",
//     backgroundColor: "#E6F4F1",
//     padding: 14,
//     borderRadius: 12,
//     lineHeight: 20,
//     marginBottom: 24,
//   },
//   btn: { backgroundColor: "#2B3F77", paddingVertical: 16, borderRadius: 14, alignItems: "center" },
//   btnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
// });