import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/supabase/supabase";
import { goNext, signOutToStart } from "@/lib/authGate";
import OnboardingButton from "@/components/onboarding/OnboardingButton";
import { ob } from "@/styles/onboarding";

/** Shown right after login. ONLY name and phone are required. */
export default function ProfileSetup() {
  const router = useRouter();
  const phoneRef = useRef<TextInput>(null);

  const [role, setRole] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/auth/get-started");
          return;
        }
        const { data, error: loadError } = await supabase
          .from("help_app_profiles")
          .select("role, name, phone")
          .eq("id", user.id)
          .maybeSingle();
        if (loadError) throw loadError;

        setRole(data?.role ?? null);
        setName(data?.name ?? "");
        setPhone(data?.phone ?? user.phone ?? "");
      } catch {
        setError("Could not load your details. Please check your internet and try again.");
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const digits = phone.replace(/\D/g, "");
  const nameOk = name.trim().length >= 2;
  const phoneOk = digits.length >= 10 && digits.length <= 15;

  const save = async () => {
    setSubmitted(true);
    setError(null);
    if (!nameOk || !phoneOk) return;

    try {
      setSaving(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Your session has ended. Please log in again.");

      const cleanPhone = (phone.trim().startsWith("+") ? "+" : "") + digits;

      const { data, error: saveError } = await supabase
        .from("help_app_profiles")
        .update({ name: name.trim(), phone: cleanPhone })
        .eq("id", user.id)
        .select("id");

      if (saveError) throw saveError;
      if (!data || data.length === 0) {
        throw new Error("Your details could not be saved. Please log out and log in again.");
      }

      await goNext(router);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[ob.screen, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator size="large" color="#2B3F77" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={ob.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={ob.scroll} keyboardShouldPersistTaps="handled">
          <Text style={ob.emoji}>📝</Text>
          <Text style={ob.title}>Tell us about you</Text>
          <Text style={ob.lead}>
            {role === "guardian"
              ? "Your family member will see your name when you connect."
              : "Your Guardian will see your name and phone number."}
          </Text>

          <Text style={ob.label}>Your name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="For example: Ramesh Kumar"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            onSubmitEditing={() => phoneRef.current?.focus()}
            style={[ob.input, submitted && !nameOk && ob.inputError]}
            accessibilityLabel="Your name"
          />
          {submitted && !nameOk && <Text style={ob.errorText}>Please type your name.</Text>}

          <Text style={ob.label}>Your phone number</Text>
          <TextInput
            ref={phoneRef}
            value={phone}
            onChangeText={setPhone}
            placeholder="+91 98765 43210"
            placeholderTextColor="#9CA3AF"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="done"
            onSubmitEditing={save}
            style={[ob.input, submitted && !phoneOk && ob.inputError]}
            accessibilityLabel="Your phone number"
          />
          {submitted && !phoneOk ? (
            <Text style={ob.errorText}>Please type a phone number with 10 or more digits.</Text>
          ) : (
            <Text style={ob.hint}>Include the country code, for example +91 for India.</Text>
          )}

          {error && (
            <View style={[ob.banner, ob.bannerError]} accessibilityLiveRegion="polite">
              <Text style={ob.bannerText}>{error}</Text>
            </View>
          )}

          <OnboardingButton title="Continue" onPress={save} loading={saving} />

          <Text style={ob.footnote}>
            Only name and phone number are needed now. You can add other details later in your Profile.
          </Text>

          <OnboardingButton title="Log out" variant="link" onPress={() => signOutToStart(router)} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
