import { saveLocationLocally } from "@/lib/localLocationLog";
import { syncLatestPendingLocation } from "@/services/locationSync";
import {
  getPushTokenForUser,
  sendExpoPushNotification,
} from "@/services/pushToken";
import { supabase } from "@/supabase/supabase";

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

// ─── Timing ──────────────────────────────────────────────────────────────────

const LOCAL_CAPTURE_INTERVAL_MS = 3 * 60 * 1000;
const NORMAL_SYNC_INTERVAL_MS = 6 * 60 * 1000;
const BREACH_SYNC_INTERVAL_MS = 3 * 60 * 1000;

const HOME_RADIUS_METERS = 100;
const CACHE_TTL_MS = 10 * 60 * 1000;
const NOTIFICATION_COOLDOWN_MS = 10 * 60 * 1000;

// ─── Storage keys ────────────────────────────────────────────────────────────

const LAST_LOCAL_CAPTURE_AT_KEY = "LAST_LOCAL_CAPTURE_AT";

const LAST_REMOTE_SYNC_ATTEMPT_AT_KEY =
  "LAST_REMOTE_SYNC_ATTEMPT_AT";

const LAST_BREACH_SYNC_ATTEMPT_AT_KEY =
  "LAST_BREACH_SYNC_ATTEMPT_AT";

const LAST_REMOTE_SYNC_SUCCESS_AT_KEY =
  "LAST_REMOTE_SYNC_SUCCESS_AT";

const LAST_BREACH_SYNC_SUCCESS_AT_KEY =
  "LAST_BREACH_SYNC_SUCCESS_AT";

const GEOFENCE_BREACHED_KEY = "GEOFENCE_BREACHED";
const LEFT_HOME_KEY = "LEFT_HOME";

const CACHED_SAFE_ZONES_KEY = "CACHED_SAFE_ZONES";
const CACHED_ZONES_AT_KEY = "CACHED_ZONES_AT";

const CACHED_HOME_LOCATION_KEY =
  "CACHED_HOME_LOCATION";

const CACHED_HOME_AT_KEY = "CACHED_HOME_AT";

// ─── Types ───────────────────────────────────────────────────────────────────

interface BackgroundLocation {
  timestamp?: number;

  coords?: {
    latitude?: number;
    longitude?: number;
  };
}

interface SafeZone {
  center_lat: number | string;
  center_lng: number | string;
  radius_meters: number | string;
}

interface HomeLocation {
  latitude: number;
  longitude: number;
}

interface NetworkResult<T> {
  success: boolean;
  data: T;
}

type SafetyTransition =
  | "entered_breach"
  | "returned_safe"
  | "unchanged";

type HomeTransition =
  | "left_home"
  | "returned_home"
  | "unchanged";

let callbackSequence = 0;

// ─── Logging ─────────────────────────────────────────────────────────────────

function createCallbackId(): string {
  callbackSequence += 1;

  return `${Date.now()}-${callbackSequence}`;
}

function logStage(
  callbackId: string,
  stageNumber: number,
  stageName: string,
  details?: unknown,
): void {
  const prefix =
    `[BG:${callbackId}] ${stageNumber} ${stageName}`;

  if (details === undefined) {
    console.log(prefix);
    return;
  }

  console.log(prefix, details);
}

function logStageError(
  callbackId: string,
  stageName: string,
  error: unknown,
): void {
  if (error instanceof Error) {
    console.log(
      `❌ [BG:${callbackId}] ${stageName}:`,
      error.message,
    );

    if (error.stack) {
      console.log(
        `❌ [BG:${callbackId}] ${stageName} stack:`,
        error.stack,
      );
    }

    return;
  }

  console.log(
    `❌ [BG:${callbackId}] ${stageName}:`,
    String(error),
  );
}

function logErr(
  label: string,
  error: unknown,
): void {
  if (error instanceof Error) {
    console.log(`❌ ${label}:`, error.message);

    if (error.stack) {
      console.log("   stack:", error.stack);
    }

    return;
  }

  if (error && typeof error === "object") {
    try {
      console.log(
        `❌ ${label}:`,
        JSON.stringify(error),
      );
    } catch {
      console.log(
        `❌ ${label}: [unserializable error]`,
        error,
      );
    }

    return;
  }

  console.log(`❌ ${label}:`, String(error));
}

// ─── Generic helpers ─────────────────────────────────────────────────────────

function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
  fallback: T,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return Promise.race([
    promise.catch((error) => {
      logErr(
        `${label} threw before timeout`,
        error,
      );

      return fallback;
    }),

    new Promise<T>((resolve) => {
      timer = setTimeout(() => {
        console.log(
          `⏱️ Timeout hit for: ${label}`,
        );

        resolve(fallback);
      }, milliseconds);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function readStoredNumber(
  key: string,
): Promise<number> {
  const rawValue =
    await AsyncStorage.getItem(key);

  const parsedValue = Number(rawValue ?? 0);

  return Number.isFinite(parsedValue)
    ? parsedValue
    : 0;
}

function selectNewestLocation(
  locations: BackgroundLocation[],
): BackgroundLocation | null {
  if (
    !Array.isArray(locations) ||
    locations.length === 0
  ) {
    return null;
  }

  return locations.reduce<BackgroundLocation>(
    (newest, current) => {
      const newestTimestamp =
        typeof newest.timestamp === "number"
          ? newest.timestamp
          : 0;

      const currentTimestamp =
        typeof current.timestamp === "number"
          ? current.timestamp
          : 0;

      return currentTimestamp >= newestTimestamp
        ? current
        : newest;
    },
    locations[0],
  );
}

function getDistanceInMeters(
  latitude1: number,
  longitude1: number,
  latitude2: number,
  longitude2: number,
): number {
  const earthRadiusMeters = 6_371_000;

  const latitudeDifference =
    ((latitude2 - latitude1) * Math.PI) / 180;

  const longitudeDifference =
    ((longitude2 - longitude1) * Math.PI) / 180;

  const value =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos((latitude1 * Math.PI) / 180) *
      Math.cos((latitude2 * Math.PI) / 180) *
      Math.sin(longitudeDifference / 2) ** 2;

  return (
    earthRadiusMeters *
    2 *
    Math.atan2(
      Math.sqrt(value),
      Math.sqrt(1 - value),
    )
  );
}

// ─── Foreground cache warm-up ────────────────────────────────────────────────

async function loadSafeZonesFromNetwork(
  userId: string,
): Promise<NetworkResult<SafeZone[]>> {
  console.log(
    "▶️ loadSafeZonesFromNetwork:",
    userId,
  );

  try {
    const { data, error } = await supabase
      .from("help_app_safe_zones")
      .select(
        "center_lat, center_lng, radius_meters",
      )
      .eq("user_id", userId)
      .eq("active", true);

    if (error) {
      logErr(
        "loadSafeZonesFromNetwork query error",
        error,
      );

      return {
        success: false,
        data: [],
      };
    }

    return {
      success: true,
      data: data ?? [],
    };
  } catch (error) {
    logErr(
      "loadSafeZonesFromNetwork error",
      error,
    );

    return {
      success: false,
      data: [],
    };
  }
}

async function loadHomeLocationFromNetwork(
  userId: string,
): Promise<NetworkResult<HomeLocation | null>> {
  console.log(
    "▶️ loadHomeLocationFromNetwork:",
    userId,
  );

  try {
    const { data, error } = await supabase
      .from("help_app_user_locations")
      .select("lat, lng")
      .eq("user_id", userId)
      .eq("is_home", true)
      .maybeSingle();

    if (error) {
      logErr(
        "loadHomeLocationFromNetwork query error",
        error,
      );

      return {
        success: false,
        data: null,
      };
    }

    if (!data) {
      return {
        success: true,
        data: null,
      };
    }

    return {
      success: true,
      data: {
        latitude: Number(data.lat),
        longitude: Number(data.lng),
      },
    };
  } catch (error) {
    logErr(
      "loadHomeLocationFromNetwork error",
      error,
    );

    return {
      success: false,
      data: null,
    };
  }
}

/**
 * Called from foreground tracking setup.
 *
 * Failed refreshes do not overwrite the last-known-good cache.
 */
export async function warmLocationCaches(
  userId: string,
): Promise<void> {
  const [
    safeZoneResult,
    homeResult,
  ] = await Promise.all([
    loadSafeZonesFromNetwork(userId),
    loadHomeLocationFromNetwork(userId),
  ]);

  const writes: Promise<void>[] = [];

  if (safeZoneResult.success) {
    writes.push(
      AsyncStorage.setItem(
        CACHED_SAFE_ZONES_KEY,
        JSON.stringify(safeZoneResult.data),
      ),
    );

    writes.push(
      AsyncStorage.setItem(
        CACHED_ZONES_AT_KEY,
        String(Date.now()),
      ),
    );
  } else {
    console.log(
      "⚠️ Safe-zone refresh failed; preserving existing cache",
    );
  }

  if (homeResult.success) {
    if (homeResult.data) {
      writes.push(
        AsyncStorage.setItem(
          CACHED_HOME_LOCATION_KEY,
          JSON.stringify(homeResult.data),
        ),
      );
    } else {
      writes.push(
        AsyncStorage.removeItem(
          CACHED_HOME_LOCATION_KEY,
        ),
      );
    }

    writes.push(
      AsyncStorage.setItem(
        CACHED_HOME_AT_KEY,
        String(Date.now()),
      ),
    );
  } else {
    console.log(
      "⚠️ Home refresh failed; preserving existing cache",
    );
  }

  await Promise.all(writes);

  console.log(
    "✅ Location safety caches warmed",
  );
}

// ─── Background cache reads ──────────────────────────────────────────────────

async function readCachedSafeZones(
  callbackId: string,
): Promise<SafeZone[]> {
  try {
    const values =
      await AsyncStorage.multiGet([
        CACHED_SAFE_ZONES_KEY,
        CACHED_ZONES_AT_KEY,
      ]);

    const cachedJson =
      values[0]?.[1] ?? null;

    const cachedAt =
      Number(values[1]?.[1] ?? 0);

    if (!cachedJson) {
      logStage(
        callbackId,
        8,
        "SAFE_ZONE_CACHE_MISSING",
      );

      return [];
    }

    const parsed =
      JSON.parse(cachedJson) as SafeZone[];

    logStage(
      callbackId,
      8,
      "SAFE_ZONE_CACHE_READ",
      {
        zoneCount: Array.isArray(parsed)
          ? parsed.length
          : 0,

        cacheAgeMs: cachedAt
          ? Date.now() - cachedAt
          : null,

        stale:
          !cachedAt ||
          Date.now() - cachedAt >
            CACHE_TTL_MS,
      },
    );

    return Array.isArray(parsed)
      ? parsed
      : [];
  } catch (error) {
    logStageError(
      callbackId,
      "SAFE_ZONE_CACHE_READ_FAILED",
      error,
    );

    return [];
  }
}

async function readCachedHomeLocation(
  callbackId: string,
): Promise<HomeLocation | null> {
  try {
    const values =
      await AsyncStorage.multiGet([
        CACHED_HOME_LOCATION_KEY,
        CACHED_HOME_AT_KEY,
      ]);

    const cachedJson =
      values[0]?.[1] ?? null;

    const cachedAt =
      Number(values[1]?.[1] ?? 0);

    if (!cachedJson) {
      logStage(
        callbackId,
        9,
        "HOME_CACHE_MISSING",
      );

      return null;
    }

    const parsed =
      JSON.parse(
        cachedJson,
      ) as HomeLocation;

    const latitude =
      Number(parsed.latitude);

    const longitude =
      Number(parsed.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      throw new Error(
        "Cached home coordinates are invalid",
      );
    }

    logStage(
      callbackId,
      9,
      "HOME_CACHE_READ",
      {
        cacheAgeMs: cachedAt
          ? Date.now() - cachedAt
          : null,

        stale:
          !cachedAt ||
          Date.now() - cachedAt >
            CACHE_TTL_MS,
      },
    );

    return {
      latitude,
      longitude,
    };
  } catch (error) {
    logStageError(
      callbackId,
      "HOME_CACHE_READ_FAILED",
      error,
    );

    return null;
  }
}

// ─── Notifications and alerts ────────────────────────────────────────────────

async function sendLocalNotification(
  title: string,
  body: string,
): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,

        priority:
          Notifications
            .AndroidNotificationPriority.MAX,
      },

      trigger: null,
    });

    console.log(
      "✅ Local notification scheduled:",
      title,
    );
  } catch (error) {
    logErr(
      "sendLocalNotification error",
      error,
    );
  }
}

const ALERT_QUEUE_KEY = "PENDING_ALERTS";
const ALERT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface PendingAlert {
  id: string;
  userId: string;
  title: string;
  message: string;
  createdAt: number;
}

let queueLock: Promise<unknown> = Promise.resolve();
let flushStartedAt = 0;

async function readQueue(): Promise<PendingAlert[]> {
  const raw = await AsyncStorage.getItem(ALERT_QUEUE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function updateQueue(
  change: (queue: PendingAlert[]) => PendingAlert[],
): Promise<void> {
  const run = queueLock.then(async () => {
    const queue = await readQueue();
    await AsyncStorage.setItem(ALERT_QUEUE_KEY, JSON.stringify(change(queue)));
  });
  queueLock = run.catch(() => {});
  return run;
}

async function queueAlert(
  userId: string,
  title: string,
  message: string,
): Promise<void> {
  const createdAt = Date.now();
  const id = createdAt + "-" + Math.random().toString(36).slice(2);
  await updateQueue((queue) => [
    ...queue,
    { id, userId, title, message, createdAt },
  ]);
}

async function deliverAlert(alert: PendingAlert): Promise<boolean> {
  const { data: links, error: linkError } = await supabase
    .from("help_app_guardian_links")
    .select("guardian_id")
    .eq("user_id", alert.userId)
    .eq("status", "approved");

  if (linkError) {
    logErr("alert guardian lookup error", linkError);
    return false;
  }

  if (!links?.length) {
    console.log("⚠️ No approved guardian found");
    return true;
  }

  const delayed = Date.now() - alert.createdAt > 2 * 60 * 1000;
  const message = delayed
    ? alert.message + " (delayed, happened at " +
      new Date(alert.createdAt).toLocaleTimeString() + ")"
    : alert.message;

  const { error } = await supabase.from("help_app_alerts").insert(
    links.map((link: any) => ({
      user_id: alert.userId,
      guardian_id: link.guardian_id,
      alert_type: "zone_exit",
      message,
    })),
  );

  if (error) {
    logErr("alert insert error", error);
    return false;
  }

  console.log("✅ Alerts inserted:", links.length);

  for (const link of links) {
    try {
      const token = await getPushTokenForUser(link.guardian_id);

      if (!token) {
        console.log("⚠️ Guardian push token missing:", link.guardian_id);
        continue;
      }

      await sendExpoPushNotification(token, alert.title, message);
    } catch (pushError) {
      logErr("alert push error", pushError);
    }
  }

  return true;
}

async function flushAlertQueue(userId: string): Promise<void> {
  if (Date.now() - flushStartedAt < 60_000) return;
  flushStartedAt = Date.now();

  try {
    for (const alert of await readQueue()) {
      if (alert.userId !== userId) continue;

      const expired = Date.now() - alert.createdAt > ALERT_MAX_AGE_MS;

      if (!expired && !(await deliverAlert(alert))) {
        console.log("⏳ Alert kept for retry");
        break;
      }

      await updateQueue((queue) => queue.filter((a) => a.id !== alert.id));
    }
  } catch (error) {
    logErr("flushAlertQueue error", error);
  } finally {
    flushStartedAt = 0;
  }
}

const alertClaimedAt: Record<string, number> = {};

async function isCoolingDown(
  key: string,
): Promise<boolean> {
  const now = Date.now();

  // Checked and set with no await in between, so parallel callbacks cannot both pass.
  if (now - (alertClaimedAt[key] ?? 0) < NOTIFICATION_COOLDOWN_MS) {
    return true;
  }

  alertClaimedAt[key] = now;

  try {
    const lastSent = await readStoredNumber(key);

    if (now - lastSent < NOTIFICATION_COOLDOWN_MS) {
      alertClaimedAt[key] = lastSent;
      return true;
    }

    return false;
  } catch (error) {
    logErr(`isCoolingDown error (${key})`, error);
    return false;
  }
}

async function markNotificationSent(
  key: string,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      key,
      String(Date.now()),
    );
  } catch (error) {
    logErr(
      `markNotificationSent error (${key})`,
      error,
    );
  }
}

// ─── Safety alert execution ──────────────────────────────────────────────────

async function runSafeZoneAlert(
  callbackId: string,
  userId: string,
): Promise<void> {
  const coolingDown =
    await isCoolingDown(
      "ZONE_ALERT_LAST_SENT",
    );

  if (coolingDown) {
    logStage(
      callbackId,
      21,
      "SAFE_ZONE_ALERT_COOLDOWN_ACTIVE",
    );

    return;
  }

  const title = "🚨 Safe Zone Alert";

  const userBody =
    "You have crossed outside the safe zone!";

  const guardianBody =
    "Your linked user has crossed outside the safe zone!";

  await sendLocalNotification(
    title,
    userBody,
  );

  await queueAlert(userId, title, guardianBody);
  await markNotificationSent("ZONE_ALERT_LAST_SENT");
  await flushAlertQueue(userId);

  logStage(
    callbackId,
    21,
    "SAFE_ZONE_ALERT_FLOW_COMPLETE",
  );
}

async function runHomeExitAlert(
  callbackId: string,
  userId: string,
): Promise<void> {
  const coolingDown =
    await isCoolingDown(
      "HOME_ALERT_LAST_SENT",
    );

  if (coolingDown) {
    logStage(
      callbackId,
      22,
      "HOME_ALERT_COOLDOWN_ACTIVE",
    );

    return;
  }

  const title = "🏠 User Left Home";
  const userBody =
    "You have left the home area.";

  const guardianBody =
    "Your linked user has left the home area.";

  await sendLocalNotification(
    title,
    userBody,
  );

  await queueAlert(userId, title, guardianBody + " (home)");
  await markNotificationSent("HOME_ALERT_LAST_SENT");
  await flushAlertQueue(userId);

  logStage(
    callbackId,
    22,
    "HOME_ALERT_FLOW_COMPLETE",
  );
}

// ─── Background worker ───────────────────────────────────────────────────────

export async function handleBackgroundLocationTask({
  data,
  error,
}: any): Promise<void> {
  const callbackId = createCallbackId();
  const callbackStartedAt = Date.now();

  logStage(
    callbackId,
    1,
    "CALLBACK_RECEIVED",
    {
      receivedAt:
        new Date().toISOString(),
    },
  );

  try {
    if (error) {
      logStageError(
        callbackId,
        "TASK_MANAGER_ERROR",
        error,
      );

      return;
    }

    if (!data) {
      logStage(
        callbackId,
        2,
        "CALLBACK_EXIT_NO_DATA",
      );

      return;
    }

    const { locations } = data as {
      locations?: BackgroundLocation[];
    };

    logStage(
      callbackId,
      2,
      "LOCATION_BATCH_RECEIVED",
      {
        batchSize:
          locations?.length ?? 0,
      },
    );

    const selectedLocation =
      selectNewestLocation(
        locations ?? [],
      );

    if (!selectedLocation?.coords) {
      logStage(
        callbackId,
        3,
        "CALLBACK_EXIT_NO_LOCATION",
      );

      return;
    }

    const latitude = Number(
      selectedLocation.coords.latitude,
    );

    const longitude = Number(
      selectedLocation.coords.longitude,
    );

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      logStage(
        callbackId,
        3,
        "CALLBACK_EXIT_INVALID_COORDINATES",
        {
          latitude,
          longitude,
        },
      );

      return;
    }

    const sourceTimestamp =
      typeof selectedLocation.timestamp ===
        "number" &&
      selectedLocation.timestamp > 0
        ? selectedLocation.timestamp
        : Date.now();

    const recordedAt =
      new Date(
        sourceTimestamp,
      ).toISOString();

    logStage(
      callbackId,
      3,
      "LOCATION_SELECTED",
      {
        latitude,
        longitude,
        recordedAt,

        locationAgeMs:
          Date.now() -
          sourceTimestamp,
      },
    );

    // Save callback delivery marker for health checks.
    logStage(
      callbackId,
      4,
      "LAST_LOCATION_WRITE_START",
    );

    await withTimeout(
      AsyncStorage.setItem(
        "LAST_LOCATION",
        JSON.stringify({
          latitude,
          longitude,
          timestamp:
            new Date().toISOString(),
          sourceTimestamp:
            recordedAt,
          callbackId,
        }),
      ),
      5000,
      undefined,
      `[BG:${callbackId}] LAST_LOCATION write`,
    );

    logStage(
      callbackId,
      5,
      "LAST_LOCATION_WRITE_COMPLETE",
    );

    const userId = await withTimeout(
      AsyncStorage.getItem(
        "CURRENT_USER_ID",
      ),
      5000,
      null,
      `[BG:${callbackId}] CURRENT_USER_ID read`,
    );

    if (!userId) {
      logStage(
        callbackId,
        6,
        "CALLBACK_EXIT_NO_USER",
      );

      return;
    }

    logStage(
      callbackId,
      6,
      "USER_ID_FOUND",
      {
        userId,
      },
    );

    // Background task reads cached safety data only.
    // It does not refresh safe zones or home through Supabase here.
    logStage(
      callbackId,
      7,
      "SAFETY_CACHE_READ_START",
    );

    const [
      safeZones,
      homeLocation,
      previousBreachRaw,
      previousLeftHomeRaw,
      lastLocalCaptureAt,
      lastRemoteSyncAttemptAt,
      lastBreachSyncAttemptAt,
    ] = await Promise.all([
      readCachedSafeZones(callbackId),
      readCachedHomeLocation(callbackId),

      AsyncStorage.getItem(
        GEOFENCE_BREACHED_KEY,
      ),

      AsyncStorage.getItem(
        LEFT_HOME_KEY,
      ),

      readStoredNumber(
        LAST_LOCAL_CAPTURE_AT_KEY,
      ),

      readStoredNumber(
        LAST_REMOTE_SYNC_ATTEMPT_AT_KEY,
      ),

      readStoredNumber(
        LAST_BREACH_SYNC_ATTEMPT_AT_KEY,
      ),
    ]);

    logStage(
      callbackId,
      10,
      "SAFETY_CACHE_READ_COMPLETE",
      {
        safeZoneCount:
          safeZones.length,

        homeAvailable:
          !!homeLocation,
      },
    );

    // ── Safe-zone evaluation ─────────────────────────────────────────────

    const wasBreached =
      previousBreachRaw === "true";

    let isBreached = wasBreached;

    let safetyTransition:
      SafetyTransition = "unchanged";

    let insideAnySafeZone:
      boolean | null = null;

    if (safeZones.length > 0) {
      insideAnySafeZone =
        safeZones.some((zone) => {
          const zoneLatitude =
            Number(zone.center_lat);

          const zoneLongitude =
            Number(zone.center_lng);

          const zoneRadius =
            Number(zone.radius_meters);

          if (
            !Number.isFinite(
              zoneLatitude,
            ) ||
            !Number.isFinite(
              zoneLongitude,
            ) ||
            !Number.isFinite(
              zoneRadius,
            )
          ) {
            return false;
          }

          return (
            getDistanceInMeters(
              latitude,
              longitude,
              zoneLatitude,
              zoneLongitude,
            ) <= zoneRadius
          );
        });

      isBreached =
        !insideAnySafeZone;

      if (
        !wasBreached &&
        isBreached
      ) {
        safetyTransition =
          "entered_breach";
      } else if (
        wasBreached &&
        !isBreached
      ) {
        safetyTransition =
          "returned_safe";
      }
    }

    logStage(
      callbackId,
      11,
      "SAFE_ZONE_STATE_CALCULATED",
      {
        wasBreached,
        isBreached,
        insideAnySafeZone,
        safetyTransition,
      },
    );

    // ── Home evaluation ──────────────────────────────────────────────────

    const wasLeftHome =
      previousLeftHomeRaw === "true";

    let isAwayFromHome =
      wasLeftHome;

    let homeTransition:
      HomeTransition = "unchanged";

    let distanceFromHome:
      number | null = null;

    if (homeLocation) {
      distanceFromHome =
        getDistanceInMeters(
          latitude,
          longitude,
          homeLocation.latitude,
          homeLocation.longitude,
        );

      isAwayFromHome =
        distanceFromHome >
        HOME_RADIUS_METERS;

      if (
        !wasLeftHome &&
        isAwayFromHome
      ) {
        homeTransition =
          "left_home";
      } else if (
        wasLeftHome &&
        !isAwayFromHome
      ) {
        homeTransition =
          "returned_home";
      }
    }

    logStage(
      callbackId,
      12,
      "HOME_STATE_CALCULATED",
      {
        wasLeftHome,
        isAwayFromHome,

        distanceFromHome:
          distanceFromHome === null
            ? null
            : Math.round(
                distanceFromHome,
              ),

        homeTransition,
      },
    );

    // ── Local capture decision ───────────────────────────────────────────

    const now = Date.now();

    const normalCaptureDue =
      !lastLocalCaptureAt ||
      now - lastLocalCaptureAt >=
        LOCAL_CAPTURE_INTERVAL_MS;

    const transitionCaptureRequired =
      safetyTransition ===
        "entered_breach" ||
      safetyTransition ===
        "returned_safe";

    const shouldCaptureLocally =
      normalCaptureDue ||
      transitionCaptureRequired;

    logStage(
      callbackId,
      13,
      "LOCAL_CAPTURE_DECISION",
      {
        shouldCapture:
          shouldCaptureLocally,

        normalCaptureDue,
        transitionCaptureRequired,

        millisecondsSinceLastCapture:
          lastLocalCaptureAt
            ? now -
              lastLocalCaptureAt
            : null,
      },
    );

    let localCaptureSucceeded = true;

    if (shouldCaptureLocally) {
      logStage(
        callbackId,
        14,
        "SQLITE_INSERT_START",
      );

      try {
        const localEntry =
          saveLocationLocally(
            userId,
            latitude,
            longitude,
            recordedAt,
          );

        await AsyncStorage.setItem(
          LAST_LOCAL_CAPTURE_AT_KEY,
          String(now),
        );

        logStage(
          callbackId,
          15,
          "SQLITE_INSERT_SUCCESS",
          {
            entryId:
              localEntry.id,

            recordedAt:
              localEntry.recorded_at,
          },
        );
      } catch (sqliteError) {
        localCaptureSucceeded =
          false;

        logStageError(
          callbackId,
          "SQLITE_INSERT_FAILED",
          sqliteError,
        );
      }
    } else {
      logStage(
        callbackId,
        14,
        "SQLITE_INSERT_SKIPPED",
      );
    }

    // Persist safety state before network work.
    if (
      safetyTransition ===
      "entered_breach"
    ) {
      await AsyncStorage.setItem(
        GEOFENCE_BREACHED_KEY,
        "true",
      );

      logStage(
        callbackId,
        16,
        "BREACH_STATE_PERSISTED",
      );
    } else if (
      safetyTransition ===
      "returned_safe"
    ) {
      await AsyncStorage.removeItem(
        GEOFENCE_BREACHED_KEY,
      );

      logStage(
        callbackId,
        16,
        "SAFE_RETURN_STATE_PERSISTED",
      );
    } else {
      logStage(
        callbackId,
        16,
        "SAFETY_STATE_UNCHANGED",
      );
    }

    if (
      homeTransition === "left_home"
    ) {
      await AsyncStorage.setItem(
        LEFT_HOME_KEY,
        "true",
      );
    } else if (
      homeTransition ===
      "returned_home"
    ) {
      await AsyncStorage.removeItem(
        LEFT_HOME_KEY,
      );
    }

    // ── Remote sync decision ─────────────────────────────────────────────

    const immediateSafetySync =
      safetyTransition ===
        "entered_breach" ||
      safetyTransition ===
        "returned_safe";

    const breachSyncDue =
      isBreached &&
      (!lastBreachSyncAttemptAt ||
        now -
          lastBreachSyncAttemptAt >=
          BREACH_SYNC_INTERVAL_MS);

    const normalSyncDue =
      !isBreached &&
      (!lastRemoteSyncAttemptAt ||
        now -
          lastRemoteSyncAttemptAt >=
          NORMAL_SYNC_INTERVAL_MS);

    const shouldAttemptSync =
      immediateSafetySync ||
      breachSyncDue ||
      normalSyncDue;

    logStage(
      callbackId,
      17,
      "REMOTE_SYNC_DECISION",
      {
        shouldAttemptSync,
        immediateSafetySync,
        breachSyncDue,
        normalSyncDue,
        isBreached,
        localCaptureSucceeded,
      },
    );

    if (
      shouldAttemptSync &&
      localCaptureSucceeded
    ) {
      const attemptTime =
        Date.now();

      await AsyncStorage.setItem(
        LAST_REMOTE_SYNC_ATTEMPT_AT_KEY,
        String(attemptTime),
      );

      if (isBreached) {
        await AsyncStorage.setItem(
          LAST_BREACH_SYNC_ATTEMPT_AT_KEY,
          String(attemptTime),
        );
      }

      logStage(
        callbackId,
        18,
        "REMOTE_SYNC_START",
      );

    //   const syncResult =
    //     await withTimeout(
    //       syncLatestPendingLocation(
    //         userId,
    //         callbackId,
    //       ),
    //       10_000,
    //       {
    //         outcome:
    //           "failed" as const,

    //         reason:
    //           "Worker sync wrapper timed out",
    //       },
    //       `[BG:${callbackId}] latest pending sync`,
    //     );

    const syncResult =
        await syncLatestPendingLocation(
        userId,
        callbackId,
    );

      logStage(
        callbackId,
        19,
        "REMOTE_SYNC_RETURNED",
        syncResult,
      );

      if (
        syncResult.outcome ===
        "synced"
      ) {
        const successTime =
          Date.now();

        await AsyncStorage.setItem(
          LAST_REMOTE_SYNC_SUCCESS_AT_KEY,
          String(successTime),
        );

        if (isBreached) {
          await AsyncStorage.setItem(
            LAST_BREACH_SYNC_SUCCESS_AT_KEY,
            String(successTime),
          );
        }
      }
    } else if (
      shouldAttemptSync &&
      !localCaptureSucceeded
    ) {
      logStage(
        callbackId,
        18,
        "REMOTE_SYNC_SKIPPED_SQLITE_FAILURE",
      );
    } else {
      logStage(
        callbackId,
        18,
        "REMOTE_SYNC_SKIPPED_NOT_DUE",
      );
    }

    // ── Best-effort notifications after capture and location sync ────────

    logStage(
      callbackId,
      20,
      "ALERT_PROCESSING_START",
    );

    await withTimeout(flushAlertQueue(userId), 10_000, undefined, "alert queue flush");

    if (
      safetyTransition ===
      "entered_breach"
    ) {
      await withTimeout(
        runSafeZoneAlert(
          callbackId,
          userId,
        ),
        10_000,
        undefined,
        `[BG:${callbackId}] safe-zone alert`,
      );
    }

    if (
      safetyTransition ===
      "returned_safe"
    ) {
      logStage(
        callbackId,
        21,
        "USER_RETURNED_TO_SAFE_ZONE",
      );
    }

    if (
      homeTransition === "left_home"
    ) {
      await withTimeout(
        runHomeExitAlert(
          callbackId,
          userId,
        ),
        10_000,
        undefined,
        `[BG:${callbackId}] home alert`,
      );
    }

    if (
      homeTransition ===
      "returned_home"
    ) {
      logStage(
        callbackId,
        22,
        "USER_RETURNED_HOME",
      );
    }

    logStage(
      callbackId,
      23,
      "ALERT_PROCESSING_COMPLETE",
    );

    logStage(
      callbackId,
      99,
      "CALLBACK_COMPLETE",
      {
        durationMs:
          Date.now() -
          callbackStartedAt,
      },
    );
  } catch (workerError) {
    logStageError(
      callbackId,
      "CALLBACK_FATAL_ERROR",
      workerError,
    );

    logStage(
      callbackId,
      99,
      "CALLBACK_FAILED",
      {
        durationMs:
          Date.now() -
          callbackStartedAt,
      },
    );
  }
}