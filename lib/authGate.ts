import AsyncStorage from "@react-native-async-storage/async-storage";
import { signOutAndCleanup } from "@/services/sessionSync";
import type { Href, useRouter } from "expo-router";
import { supabase } from "@/supabase/supabase";

type AppRouter = ReturnType<typeof useRouter>;

/**
 * Where a signed-in person must be, decided ONLY by their data:
 *
 *   no profile / unknown role      -> /auth/get-started
 *   name or phone missing          -> /auth/profile-setup
 *   guardian, no approved link     -> /auth/guardian-qr-intro   (then /auth/guardian-qr)
 *   user,     no approved link     -> /auth/connect-guardian
 *   everything done                -> /(tabs)
 *
 * Because every screen and every redirect asks this one function, two
 * redirects can never disagree, which is what causes redirect loops.
 */
export type GateRoute =
  | "/auth/get-started"
  | "/auth/profile-setup"
  | "/auth/guardian-qr-intro"
  | "/auth/connect-guardian"
  | "/(tabs)";

export type AppRole = "user" | "guardian";

/** Set when a User removes their own last Guardian, so they stay in the app. */
export const stayWithoutGuardianKey = (userId: string) => `ha_stay_without_guardian:${userId}`;

export async function resolveNextRoute(): Promise<GateRoute> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) return "/auth/get-started";

  const { data: profile, error: profileError } = await supabase
    .from("help_app_profiles")
    .select("role, name, phone")
    .eq("id", user.id)
    .maybeSingle();

  // Network/DB problem: throw so callers show a retry instead of
  // wrongly sending a complete profile back to the setup screen.
  if (profileError) throw profileError;

  if (!profile) return "/auth/get-started";
  if (profile.role !== "user" && profile.role !== "guardian") {
    return "/auth/get-started";
  }

  const nameOk = typeof profile.name === "string" && profile.name.trim().length > 0;
  const phoneOk = typeof profile.phone === "string" && profile.phone.trim().length > 0;
  if (!nameOk || !phoneOk) return "/auth/profile-setup";

  const column = profile.role === "guardian" ? "guardian_id" : "user_id";
  const { count, error: linkError } = await supabase
    .from("help_app_guardian_links")
    .select("id", { count: "exact", head: true })
    .eq(column, user.id)
    .eq("status", "approved");

  if (linkError) throw linkError;

  if ((count ?? 0) === 0) {
    if (profile.role === "user" && (await AsyncStorage.getItem(stayWithoutGuardianKey(user.id)))) {
      return "/(tabs)";
    }
    return profile.role === "guardian"
      ? "/auth/guardian-qr-intro"
      : "/auth/connect-guardian";
  }

  await AsyncStorage.removeItem(stayWithoutGuardianKey(user.id));
  return "/(tabs)";
}

/** Resolve and navigate. Returns the route it chose. */
export async function goNext(router: AppRouter): Promise<GateRoute> {
  const route = await resolveNextRoute();
  router.replace(route as Href);
  return route;
}

/** Escape hatch shown on gate screens so nobody is ever stuck. */
export async function signOutToStart(router: AppRouter) {
  try {
    await signOutAndCleanup();
  } catch (e) {
    console.error("signOut error:", e);
  }
  router.replace("/auth/get-started" as Href);
}
