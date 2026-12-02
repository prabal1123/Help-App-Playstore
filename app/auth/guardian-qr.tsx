// import { useEffect, useRef, useState } from "react";
// import { View, Text, Pressable, Alert, StyleSheet, ActivityIndicator } from "react-native";
// import { SafeAreaView } from "react-native-safe-area-context";
// import { useRouter } from "expo-router";
// import QRCode from "react-native-qrcode-svg";
// import ViewShot from "react-native-view-shot";
// import * as MediaLibrary from "expo-media-library";
// import { supabase } from "@/supabase/supabase";

// export default function GuardianQrScreen() {
//   const router = useRouter();
//   const shotRef = useRef<ViewShot>(null);
//   const [guardianId, setGuardianId] = useState<string | null>(null);
//   const [saving, setSaving] = useState(false);
//   const [checkingLink, setCheckingLink] = useState(false);

//   useEffect(() => {
//     supabase.auth.getUser().then(({ data }) => {
//       if (data.user) setGuardianId(data.user.id);
//     });
//   }, []);

//   const qrPayload = guardianId
//     ? JSON.stringify({ type: "help_app_guardian", guardianId })
//     : "";

//   const handleDownloadQr = async () => {
//     if (!shotRef.current?.capture) return;
//     try {
//       setSaving(true);
//       const { status } = await MediaLibrary.requestPermissionsAsync();
//       if (status !== "granted") {
//         Alert.alert("Permission Needed", "Allow photo library access to save your QR code.");
//         return;
//       }
//       const uri = await shotRef.current.capture();
//       await MediaLibrary.saveToLibraryAsync(uri);
//       Alert.alert("Saved", "Your Guardian QR code has been saved to your gallery.");
//     } catch (err: any) {
//       Alert.alert("Save Failed", err?.message || "Could not save QR image.");
//     } finally {
//       setSaving(false);
//     }
//   };

//   const handleCheckConnection = async () => {
//     if (!guardianId) return;
//     try {
//       setCheckingLink(true);
//       const { data, error } = await supabase
//         .from("help_app_guardian_links")
//         .select("id")
//         .eq("guardian_id", guardianId)
//         .eq("status", "approved")
//         .limit(1);

//       if (error) throw error;
//       if (data && data.length > 0) {
//         router.replace("/(tabs)");
//       } else {
//         Alert.alert(
//           "Not Connected Yet",
//           "Ask your user to scan your QR code, upload it from gallery, or connect via your email first."
//         );
//       }
//     } catch (err: any) {
//       Alert.alert("Error", err?.message || "Could not check connection.");
//     } finally {
//       setCheckingLink(false);
//     }
//   };

//   if (!guardianId) {
//     return (
//       <View style={styles.center}>
//         <ActivityIndicator size="large" color="#2B3F77" />
//       </View>
//     );
//   }

//   return (
//     <SafeAreaView style={styles.safe}>
//       <View style={styles.container}>
//         <Text style={styles.title}>Your Guardian QR Code</Text>
//         <Text style={styles.sub}>Show this code or download it to link with your user.</Text>

//         <ViewShot ref={shotRef} options={{ format: "png", quality: 1 }}>
//           <View style={styles.qrCard}>
//             <QRCode value={qrPayload} size={210} backgroundColor="#FFFFFF" color="#111827" />
//             <Text style={styles.qrCaption}>Help App • Guardian Link</Text>
//           </View>
//         </ViewShot>

//         <Pressable
//           style={[styles.secondaryBtn, saving && { opacity: 0.6 }]}
//           disabled={saving}
//           onPress={handleDownloadQr}
//         >
//           <Text style={styles.secondaryText}>
//             {saving ? "Downloading..." : "Download QR to Gallery"}
//           </Text>
//         </Pressable>

//         <Pressable
//           style={[styles.primaryBtn, checkingLink && { opacity: 0.6 }]}
//           disabled={checkingLink}
//           onPress={handleCheckConnection}
//         >
//           <Text style={styles.primaryText}>
//             {checkingLink ? "Checking Connection..." : "I Have Connected → Go to App"}
//           </Text>
//         </Pressable>
//       </View>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   safe: { flex: 1, backgroundColor: "#F9FAFB" },
//   container: { flex: 1, padding: 20, alignItems: "center", justifyContent: "center" },
//   center: { flex: 1, justifyContent: "center", alignItems: "center" },
//   title: { fontSize: 24, fontWeight: "800", color: "#111827", marginBottom: 6 },
//   sub: { fontSize: 14, color: "#4B5563", textAlign: "center", marginBottom: 24 },
//   qrCard: {
//     backgroundColor: "#FFFFFF",
//     padding: 24,
//     borderRadius: 20,
//     alignItems: "center",
//     elevation: 3,
//     marginBottom: 24,
//   },
//   qrCaption: { marginTop: 12, fontSize: 13, fontWeight: "600", color: "#374151" },
//   secondaryBtn: {
//     width: "100%",
//     backgroundColor: "#E5E7EB",
//     paddingVertical: 15,
//     borderRadius: 14,
//     alignItems: "center",
//     marginBottom: 12,
//   },
//   secondaryText: { color: "#111827", fontSize: 15, fontWeight: "700" },
//   primaryBtn: {
//     width: "100%",
//     backgroundColor: "#0F766E",
//     paddingVertical: 16,
//     borderRadius: 14,
//     alignItems: "center",
//   },
//   primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
// });