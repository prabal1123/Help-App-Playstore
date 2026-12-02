import { StyleSheet } from "react-native";

export const NAVY = "#2B3F77";

/** Big text, big buttons, high contrast: made for first-time and elderly users. */
export const ob = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F3F4F6" },
  scroll: { padding: 24, paddingBottom: 48, flexGrow: 1 },
  emoji: { fontSize: 56, textAlign: "center", marginTop: 8 },
  title: { fontSize: 30, fontWeight: "800", color: "#111827", textAlign: "center", marginTop: 12 },
  lead: { fontSize: 19, lineHeight: 28, color: "#4B5563", textAlign: "center", marginTop: 10 },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardEmoji: { fontSize: 34 },
  cardTitle: { fontSize: 22, fontWeight: "800", color: "#111827", flexShrink: 1 },
  cardText: { fontSize: 18, lineHeight: 26, color: "#374151", marginTop: 10 },
  bulletRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  bulletDot: { fontSize: 18, lineHeight: 26, color: NAVY, fontWeight: "800" },
  bulletText: { flex: 1, fontSize: 18, lineHeight: 26, color: "#374151" },

  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 14, marginTop: 14 },
  stepNum: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: NAVY,
    color: "#fff",
    textAlign: "center",
    textAlignVertical: "center",
    lineHeight: 40,
    fontSize: 20,
    fontWeight: "800",
    overflow: "hidden",
  },
  stepText: { flex: 1, fontSize: 19, lineHeight: 28, color: "#111827" },

  label: { fontSize: 18, fontWeight: "700", color: "#111827", marginTop: 22, marginBottom: 8 },
  input: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#D1D5DB",
    paddingHorizontal: 16,
    paddingVertical: 16,
    fontSize: 20,
    color: "#111827",
  },
  inputError: { borderColor: "#DC2626" },
  hint: { fontSize: 16, color: "#6B7280", marginTop: 6, lineHeight: 22 },
  errorText: { fontSize: 16, color: "#B91C1C", marginTop: 6, fontWeight: "600" },

  banner: { borderRadius: 14, padding: 14, marginTop: 16 },
  bannerError: { backgroundColor: "#FEE2E2" },
  bannerOk: { backgroundColor: "#DCFCE7" },
  bannerInfo: { backgroundColor: "#E0E7FF" },
  bannerText: { fontSize: 18, lineHeight: 26, color: "#111827", fontWeight: "600" },

  sectionTitle: { fontSize: 20, fontWeight: "800", color: "#111827", marginTop: 28 },
  footnote: { fontSize: 16, lineHeight: 23, color: "#6B7280", textAlign: "center", marginTop: 18 },
});
