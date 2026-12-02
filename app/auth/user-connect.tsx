// import { useState, useEffect, useCallback } from "react";
// import {
//   View,
//   Text,
//   TextInput,
//   Pressable,
//   ScrollView,
//   Alert,
//   StyleSheet,
// } from "react-native";
// import { SafeAreaView } from "react-native-safe-area-context";
// import { useRouter } from "expo-router";
// import * as ImagePicker from "expo-image-picker";
// import { supabase } from "@/supabase/supabase";

// export default function UserConnectScreen() {
//   const router = useRouter();
//   const [guardianEmail, setGuardianEmail] = useState("");
//   const [statusMessage, setStatusMessage] = useState<string | null>(null);
//   const [submitting, setSubmitting] = useState(false);
//   const [isConnected, setIsConnected] = useState(false);

//   const checkApprovedConnection = useCallback(async () => {
//     const {
//       data: { user },
//     } = await supabase.auth.getUser();
//     if (!user) return;

//     const { data } = await supabase
//       .from("help_app_guardian_links")
//       .select("id, status")
//       .eq("user_id", user.id)
//       .eq("status", "approved")
//       .limit(1);

//     if (data && data.length > 0) {
//       setIsConnected(true);
//       setStatusMessage("Connected to your Guardian! You can enter the app.");
//     }
//   }, []);

//   useEffect(() => {
//     checkApprovedConnection();
//   }, [checkApprovedConnection]);

//   const linkByGuardianId = async (guardianId: string) => {
//     const {
//       data: { user },
//     } = await supabase.auth.getUser();
//     if (!user) return;

//     const { error } = await supabase.from("help_app_guardian_links").insert({
//       user_id: user.id,
//       guardian_id: guardianId,
//       status: "approved", // or "pending" if guardian approval is required
//     });

//     if (error) throw error;
//     setIsConnected(true);
//     setStatusMessage("Guardian linked successfully!");
//     router.replace("/(tabs)");
//   };

//   const handleConnectViaEmail = async () => {
//     const cleanEmail = guardianEmail.trim().toLowerCase();
//     if (!cleanEmail || !cleanEmail.includes("@")) {
//       Alert.alert("Valid Email Required", "Please enter your guardian's email address.");
//       return;
//     }

//     try {
//       setSubmitting(true);
//       setStatusMessage(null);

//       const {
//         data: { user },
//       } = await supabase.auth.getUser();
//       if (!user) throw new Error("Please sign in again.");

//       // Find guardian profile by email (requires RLS/RPC allowing lookup or matching profile)
//       const { data: guardianProfile, error: gErr } = await supabase
//         .from("help_app_profiles")
//         .select("id, name, email")
//         .eq("email", cleanEmail)
//         .eq("role", "guardian")
//         .maybeSingle();

//       if (gErr) throw gErr;
//       if (!guardianProfile) {
//         setStatusMessage(`No guardian found with "${cleanEmail}". Ask them to sign up as Guardian first.`);
//         return;
//       }

//       const { error: linkErr } = await supabase.from("help_app_guardian_links").insert({
//         user_id: user.id,
//         guardian_id: guardianProfile.id,
//         status: "approved",
//       });
//       if (linkErr) throw linkErr;

//       setIsConnected(true);
//       setStatusMessage(`Connected with ${guardianProfile.name || guardianProfile.email}!`);
//       router.replace("/(tabs)");
//     } catch (err: any) {
//       setStatusMessage(err?.message || "Could not connect via email.");
//     } finally {
//       setSubmitting(false);
//     }
//   };

//   const handlePickQrFromGallery = async () => {
//     try {
//       const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
//       if (!perm.granted) {
//         Alert.alert("Permission Needed", "Allow gallery access to choose a QR image.");
//         return;
//       }

//       const result = await ImagePicker.launchImageLibraryAsync({
//         mediaTypes: ["images"],
//         quality: 1,
//       });

//       if (result.canceled || !result.assets?.[0]) return;

//       // Note: expo-camera / expo-image-picker does not ship an offline static image QR decoder
//       // out-of-the-box in Expo SDK 54 unless you pass a decoded payload or use a QR image decoder.
//       Alert.alert(
//         "QR Image Selected",
//         "Photo selected. If camera scan is available, tap Scan QR Code, or enter your guardian's email below."
//       );
//     } catch (err: any) {
//       Alert.alert("Gallery Error", err?.message || "Could not open gallery.");
//     }
//   };

//   return (
//     <SafeAreaView style={styles.safe}>
//       <ScrollView contentContainerStyle={styles.container}>
//         <Text style={styles.title}>Connect to Your Guardian</Text>
//         <Text style={styles.subtitle}>
//           Before opening the main app, connect with your guardian in any of these ways:
//         </Text>

//         {/* Option 1: Scan QR */}
//         <Pressable style={styles.optionCard} onPress={() => router.push("/auth/scan-qr")}>
//           <Text style={styles.optionTitle}>1. Scan Guardian QR Code</Text>
//           <Text style={styles.optionSub}>Use your camera to scan the QR shown on your guardian's phone.</Text>
//         </Pressable>

//         {/* Option 2: Upload from Gallery */}
//         <Pressable style={styles.optionCard} onPress={handlePickQrFromGallery}>
//           <Text style={styles.optionTitle}>2. Upload QR From Gallery</Text>
//           <Text style={styles.optionSub}>Choose a saved QR code image from your photos.</Text>
//         </Pressable>

//         {/* Option 3: Via Email */}
//         <View style={styles.optionCard}>
//           <Text style={styles.optionTitle}>3. Connect via Guardian Email</Text>
//           <TextInput
//             style={styles.input}
//             placeholder="guardian@example.com"
//             placeholderTextColor="#9CA3AF"
//             autoCapitalize="none"
//             keyboardType="email-address"
//             value={guardianEmail}
//             onChangeText={setGuardianEmail}
//           />
//           <Pressable
//             style={[styles.emailBtn, submitting && { opacity: 0.6 }]}
//             disabled={submitting}
//             onPress={handleConnectViaEmail}
//           >
//             <Text style={styles.emailBtnText}>
//               {submitting ? "Connecting..." : "Connect via Email"}
//             </Text>
//           </Pressable>
//         </View>

//         {statusMessage ? (
//           <View style={styles.statusBox}>
//             <Text style={styles.statusText}>{statusMessage}</Text>
//           </View>
//         ) : null}

//         <Pressable
//           style={[styles.continueBtn, !isConnected && { opacity: 0.5 }]}
//           onPress={() => {
//             if (isConnected) {
//               router.replace("/(tabs)");
//             } else {
//               Alert.alert("Connection Required", "Please connect to a guardian first to continue.");
//             }
//           }}
//         >
//           <Text style={styles.continueText}>Continue to Main App →</Text>
//         </Pressable>
//       </ScrollView>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   safe: { flex: 1, backgroundColor: "#F9FAFB" },
//   container: { padding: 20, paddingBottom: 36 },
//   title: { fontSize: 26, fontWeight: "800", color: "#111827", marginBottom: 6 },
//   subtitle: { fontSize: 15, color: "#4B5563", lineHeight: 22, marginBottom: 18 },
//   optionCard: {
//     backgroundColor: "#FFFFFF",
//     borderRadius: 16,
//     padding: 16,
//     borderWidth: 1,
//     borderColor: "#E5E7EB",
//     marginBottom: 14,
//   },
//   optionTitle: { fontSize: 16, fontWeight: "700", color: "#111827", marginBottom: 4 },
//   optionSub: { fontSize: 13, color: "#6B7280", lineHeight: 19 },
//   input: {
//     marginTop: 10,
//     backgroundColor: "#F9FAFB",
//     borderWidth: 1,
//     borderColor: "#D1D5DB",
//     borderRadius: 10,
//     padding: 12,
//     fontSize: 15,
//     color: "#111827",
//     marginBottom: 10,
//   },
//   emailBtn: {
//     backgroundColor: "#2B3F77",
//     paddingVertical: 12,
//     borderRadius: 12,
//     alignItems: "center",
//   },
//   emailBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
//   statusBox: {
//     backgroundColor: "#FEF3C7",
//     padding: 12,
//     borderRadius: 12,
//     marginBottom: 14,
//   },
//   statusText: { color: "#92400E", fontSize: 14, fontWeight: "600" },
//   continueBtn: {
//     backgroundColor: "#0F766E",
//     paddingVertical: 16,
//     borderRadius: 14,
//     alignItems: "center",
//   },
//   continueText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
// });