// import { useState, useEffect } from "react";
// import {
//   View,
//   Text,
//   TextInput,
//   Pressable,
//   Alert,
//   ScrollView,
//   StyleSheet,
//   ActivityIndicator,
// } from "react-native";
// import { SafeAreaView } from "react-native-safe-area-context";
// import { useRouter, useLocalSearchParams } from "expo-router";
// import { supabase } from "@/supabase/supabase";

// export default function CompleteProfileScreen() {
//   const router = useRouter();
//   const params = useLocalSearchParams<{ role?: "user" | "guardian" }>();

//   const [name, setName] = useState("");
//   const [phone, setPhone] = useState("");
//   // Optional fields — never block saving
//   const [hometown, setHometown] = useState("");
//   const [gender, setGender] = useState("");
//   const [loading, setLoading] = useState(true);
//   const [saving, setSaving] = useState(false);
//   const [role, setRole] = useState<"user" | "guardian">(params.role || "user");

//   useEffect(() => {
//     (async () => {
//       try {
//         const {
//           data: { user },
//         } = await supabase.auth.getUser();
//         if (!user) {
//           router.replace("/auth/get-started");
//           return;
//         }

//         const { data: profile } = await supabase
//           .from("help_app_profiles")
//           .select("name, phone, hometown, gender, role")
//           .eq("id", user.id)
//           .maybeSingle();

//         const effectiveRole =
//           (params.role || profile?.role) === "guardian" ? "guardian" : "user";
//         setRole(effectiveRole);
//         if (profile?.name) setName(profile.name);
//         if (profile?.phone) setPhone(profile.phone);
//         if (profile?.hometown) setHometown(profile.hometown);
//         if (profile?.gender) setGender(profile.gender);
//       } finally {
//         setLoading(false);
//       }
//     })();
//   }, [params.role, router]);

//   const handleSave = async () => {
//     const cleanName = name.trim();
//     const cleanPhone = phone.trim();

//     if (!cleanName) {
//       Alert.alert("Name Required", "Please enter your full name.");
//       return;
//     }
//     if (!cleanPhone || cleanPhone.replace(/\D/g, "").length < 6) {
//       Alert.alert("Phone Number Required", "Please enter a valid phone number.");
//       return;
//     }

//     try {
//       setSaving(true);
//       const {
//         data: { user },
//         error: authErr,
//       } = await supabase.auth.getUser();
//       if (authErr || !user) throw new Error("Session expired. Please log in again.");

//       const { error } = await supabase.from("help_app_profiles").upsert(
//         {
//           id: user.id,
//           email: user.email,
//           role,
//           name: cleanName,
//           phone: cleanPhone,
//           hometown: hometown.trim() || null,
//           gender: gender.trim() || null,
//         },
//         { onConflict: "id" }
//       );

//       if (error) throw error;

//       if (role === "guardian") {
//         router.replace("/auth/guardian-qr-intro");
//       } else {
//         router.replace("/auth/user-connect");
//       }
//     } catch (err: any) {
//       Alert.alert("Could not save profile", err?.message || "Please try again.");
//     } finally {
//       setSaving(false);
//     }
//   };

//   if (loading) {
//     return (
//       <View style={styles.center}>
//         <ActivityIndicator size="large" color="#0F766E" />
//       </View>
//     );
//   }

//   return (
//     <SafeAreaView style={styles.safe}>
//       <ScrollView contentContainerStyle={styles.container}>
//         <Text style={styles.title}>Complete Your Profile</Text>
//         <Text style={styles.subtitle}>
//           Only your <Text style={styles.bold}>Name</Text> and{" "}
//           <Text style={styles.bold}>Phone Number</Text> are required to continue.
//         </Text>

//         <Text style={styles.label}>Full Name *</Text>
//         <TextInput
//           style={styles.input}
//           placeholder="Enter your name"
//           placeholderTextColor="#9CA3AF"
//           value={name}
//           onChangeText={setName}
//         />

//         <Text style={styles.label}>Phone Number *</Text>
//         <TextInput
//           style={styles.input}
//           placeholder="e.g. +91 9876543210"
//           placeholderTextColor="#9CA3AF"
//           keyboardType="phone-pad"
//           value={phone}
//           onChangeText={setPhone}
//         />

//         <Text style={styles.label}>Hometown / City (Optional)</Text>
//         <TextInput
//           style={styles.input}
//           placeholder="Optional"
//           placeholderTextColor="#9CA3AF"
//           value={hometown}
//           onChangeText={setHometown}
//         />

//         <Text style={styles.label}>Gender (Optional)</Text>
//         <TextInput
//           style={styles.input}
//           placeholder="Optional (Male / Female / Other)"
//           placeholderTextColor="#9CA3AF"
//           value={gender}
//           onChangeText={setGender}
//         />

//         <Pressable
//           style={[styles.btn, saving && { opacity: 0.6 }]}
//           disabled={saving}
//           onPress={handleSave}
//         >
//           <Text style={styles.btnText}>
//             {saving ? "Saving..." : "Save & Continue →"}
//           </Text>
//         </Pressable>
//       </ScrollView>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   safe: { flex: 1, backgroundColor: "#F9FAFB" },
//   container: { padding: 20 },
//   center: { flex: 1, justifyContent: "center", alignItems: "center" },
//   title: { fontSize: 26, fontWeight: "800", color: "#111827", marginBottom: 6 },
//   subtitle: { fontSize: 15, color: "#4B5563", marginBottom: 20, lineHeight: 22 },
//   bold: { fontWeight: "700", color: "#111827" },
//   label: { fontSize: 14, fontWeight: "600", color: "#374151", marginBottom: 6 },
//   input: {
//     backgroundColor: "#FFFFFF",
//     borderWidth: 1,
//     borderColor: "#D1D5DB",
//     borderRadius: 12,
//     padding: 14,
//     fontSize: 16,
//     color: "#111827",
//     marginBottom: 14,
//   },
//   btn: {
//     marginTop: 10,
//     backgroundColor: "#0F766E",
//     paddingVertical: 16,
//     borderRadius: 14,
//     alignItems: "center",
//   },
//   btnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
// });