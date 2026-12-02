import { ActivityIndicator, Pressable, StyleSheet, Text, ViewStyle } from "react-native";
import { NAVY } from "@/styles/onboarding";

type Props = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "link";
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
};

/** One big, obvious button used by all the onboarding screens. */
export default function OnboardingButton({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  accessibilityLabel,
  style,
}: Props) {
  const off = disabled || loading;
  const textColor =
    variant === "primary" || variant === "danger" ? "#FFFFFF" : variant === "secondary" ? NAVY : "#4B5563";

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: off, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        variant === "primary" && styles.primary,
        variant === "secondary" && styles.secondary,
        variant === "danger" && styles.danger,
        variant === "link" && styles.link,
        { opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.text, { color: textColor }, variant === "link" && styles.linkText]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 60,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    marginTop: 16,
  },
  primary: { backgroundColor: NAVY },
  secondary: { backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: NAVY },
  danger: { backgroundColor: "#B91C1C" },
  link: { minHeight: 48, marginTop: 8 },
  text: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  linkText: { fontSize: 17, fontWeight: "700", textDecorationLine: "underline" },
});
