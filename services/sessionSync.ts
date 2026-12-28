import { stopBackgroundTracking } from "@/services/backgroundLocation";
import { cacheAccessTokenFromSession } from "@/services/locationSync";
import { removeExpoPushToken } from "@/services/pushToken";
import { supabase } from "@/supabase/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SESSION_KEYS = [
  "CURRENT_USER_ID",
  "CACHED_SUPABASE_ACCESS_TOKEN",
  "CACHED_SUPABASE_ACCESS_TOKEN_AT",
  "CACHED_SUPABASE_ACCESS_TOKEN_EXPIRES_AT",
  "CACHED_SUPABASE_REFRESH_TOKEN",
  "CACHED_SAFE_ZONES",
  "CACHED_ZONES_AT",
  "CACHED_HOME_LOCATION",
  "CACHED_HOME_AT",
  "GEOFENCE_BREACHED",
  "LEFT_HOME",
  "ZONE_ALERT_LAST_SENT",
  "HOME_ALERT_LAST_SENT",
  "LAST_LOCATION",
];

supabase.auth.onAuthStateChange((event, session) => {
  // Deferred so no other Supabase work runs inside the auth callback
  setTimeout(async () => {
    try {
      if (event === "SIGNED_OUT") {
        await stopBackgroundTracking();
        await AsyncStorage.multiRemove(SESSION_KEYS);
      } else if (session) {
        await cacheAccessTokenFromSession(session);
      }
    } catch (error) {
      console.error("sessionSync failed", event, error);
    }
  }, 0);
});

export const signOutAndCleanup = async () => {
  await removeExpoPushToken();
  return supabase.auth.signOut();
};
