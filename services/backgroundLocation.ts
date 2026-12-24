import {
  flushLogsNow,
  installPersistentLogging,
} from "@/services/debugLogger";

installPersistentLogging();

import { initLocalLocationLog } from "@/lib/localLocationLog";
import {
  handleBackgroundLocationTask,
  warmLocationCaches,
} from "@/services/backgroundLocationWorker";
import { cacheAccessTokenFromSession } from "@/services/locationSync";
import { supabase } from "@/supabase/supabase";

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";

initLocalLocationLog();

// ─── Constants ───────────────────────────────────────────────────────────────

export const LOCATION_TASK =
  "help-app-background-location";

const PERMISSION_TIMEOUT_MS = 60_000;

const STALE_THRESHOLD_MS =
  15 * 60 * 1000;

const NOTIFICATION_PERMISSION_DENIED_KEY =
  "NOTIFICATION_PERMISSION_WAS_DENIED";

// ─── Error logging ───────────────────────────────────────────────────────────

function logErr(
  label: string,
  error: unknown,
): void {
  if (error instanceof Error) {
    console.log(
      `❌ ${label}:`,
      error.message,
    );

    if (error.stack) {
      console.log(
        "   stack:",
        error.stack,
      );
    }

    return;
  }

  if (
    error &&
    typeof error === "object"
  ) {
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

  console.log(
    `❌ ${label}:`,
    String(error),
  );
}

// ─── Global error handlers ───────────────────────────────────────────────────

(function installGlobalErrorHandlers() {
  const globalObject =
    global as any;

  if (
    globalObject.ErrorUtils
      ?.setGlobalHandler
  ) {
    const previousHandler =
      globalObject.ErrorUtils
        .getGlobalHandler?.();

    globalObject.ErrorUtils.setGlobalHandler(
      (
        error: any,
        isFatal?: boolean,
      ) => {
        console.log(
          `🔥 GLOBAL UNCAUGHT ${
            isFatal
              ? "FATAL"
              : "NON-FATAL"
          } ERROR:`,
          error?.message ??
            String(error),
        );

        if (error?.stack) {
          console.log(
            "   stack:",
            error.stack,
          );
        }

        void flushLogsNow();

        previousHandler?.(
          error,
          isFatal,
        );
      },
    );

    console.log(
      "🛡️ Global error handler installed",
    );
  } else {
    console.log(
      "⚠️ ErrorUtils not available — global handler not installed",
    );
  }

  try {
    const rejectionTracking =
      require(
        "promise/setimmediate/rejection-tracking",
      );

    rejectionTracking.enable({
      allRejections: true,

      onUnhandled: (
        _id: number,
        error: any,
      ) => {
        console.log(
          "🔥 UNHANDLED PROMISE REJECTION:",
          error?.message ??
            String(error),
        );

        if (error?.stack) {
          console.log(
            "   stack:",
            error.stack,
          );
        }

        void flushLogsNow();
      },

      onHandled: () => {},
    });

    console.log(
      "🛡️ Unhandled promise rejection tracking enabled",
    );
  } catch (error) {
    console.log(
      "⚠️ Promise rejection tracking unavailable:",
      String(error),
    );
  }
})();

// ─── Tracking mutex ──────────────────────────────────────────────────────────

let trackingStartedAt = 0;

let trackingMutex: Promise<void> =
  Promise.resolve();

/**
 * This value is reset whenever a new JavaScript runtime starts.
 *
 * Expo can sometimes report location tracking as active even when the
 * Android foreground service and its persistent notification no longer exist.
 *
 * Therefore, on the first startBackgroundTracking call in every new JS runtime,
 * we explicitly stop and recreate the native location service.
 */
let foregroundServiceReconciledThisRuntime =
  false;

function withTrackingMutex<T>(
  label: string,
  operation: () => Promise<T>,
): Promise<T> {
  const run =
    trackingMutex.then(
      () => {
        console.log(
          `🔒 [mutex] entering: ${label}`,
        );

        return operation();
      },

      () => {
        console.log(
          `🔒 [mutex] entering after previous error: ${label}`,
        );

        return operation();
      },
    );

  trackingMutex =
    run.then(
      () => {
        console.log(
          `🔓 [mutex] leaving: ${label}`,
        );
      },

      () => {
        console.log(
          `🔓 [mutex] leaving with error: ${label}`,
        );
      },
    );

  return run;
}

// ─── Notification handler ────────────────────────────────────────────────────

Notifications.setNotificationHandler({
  handleNotification:
    async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
});

// ─── Notification permission ─────────────────────────────────────────────────

export const requestNotificationPermissions =
  async (): Promise<boolean> => {
    console.log(
      "▶️ requestNotificationPermissions: start",
    );

    try {
      const existing =
        await Notifications
          .getPermissionsAsync();

      if (
        existing.status ===
        "granted"
      ) {
        console.log(
          "✅ Notification permission already granted",
        );

        return true;
      }

      const { status } =
        await Notifications
          .requestPermissionsAsync();

      const granted =
        status === "granted";

      console.log(
        granted
          ? "✅ Notification permission granted"
          : `❌ Notification permission denied: ${status}`,
      );

      return granted;
    } catch (error) {
      logErr(
        "Notification permission error",
        error,
      );

      return false;
    }
  };

export async function ensureNotificationPermission(): Promise<boolean> {
  const granted =
    await requestNotificationPermissions();

  try {
    if (granted) {
      await AsyncStorage.removeItem(
        NOTIFICATION_PERMISSION_DENIED_KEY,
      );
    } else {
      await AsyncStorage.setItem(
        NOTIFICATION_PERMISSION_DENIED_KEY,
        "true",
      );
    }
  } catch (error) {
    logErr(
      "ensureNotificationPermission flag write error",
      error,
    );
  }

  return granted;
}

export async function wasNotificationPermissionDenied(): Promise<boolean> {
  try {
    const value =
      await AsyncStorage.getItem(
        NOTIFICATION_PERMISSION_DENIED_KEY,
      );

    return value === "true";
  } catch (error) {
    logErr(
      "wasNotificationPermissionDenied error",
      error,
    );

    return false;
  }
}

// ─── Background task registration ────────────────────────────────────────────

TaskManager.defineTask(
  LOCATION_TASK,
  handleBackgroundLocationTask,
);

// ─── Permission helper ───────────────────────────────────────────────────────

async function requestPermissionWithTimeout(
  requestFunction: () => Promise<{
    status: string;
  }>,
  label: string,
  timeoutMs =
    PERMISSION_TIMEOUT_MS,
): Promise<boolean> {
  console.log(
    `▶️ requestPermissionWithTimeout: ${label}`,
  );

  return new Promise<boolean>(
    (resolve) => {
      let settled = false;

      const finish = (
        result: boolean,
      ): void => {
        if (settled) {
          return;
        }

        settled = true;
        resolve(result);
      };

      const timer =
        setTimeout(
          () => {
            console.log(
              `⏱️ ${label} permission timed out after ${timeoutMs}ms`,
            );

            finish(false);
          },
          timeoutMs,
        );

      requestFunction()
        .then(({ status }) => {
          clearTimeout(timer);

          console.log(
            `${
              status === "granted"
                ? "✅"
                : "❌"
            } ${label} permission status:`,
            status,
          );

          finish(
            status ===
              "granted",
          );
        })
        .catch((error) => {
          clearTimeout(timer);

          logErr(
            `${label} permission error`,
            error,
          );

          finish(false);
        });
    },
  );
}

// ─── Location tracking configuration ─────────────────────────────────────────

const TRACKING_OPTIONS: Location.LocationTaskOptions =
  {
    accuracy:
      Location.Accuracy.High,

    timeInterval: 10_000,

    distanceInterval: 0,

    deferredUpdatesInterval:
      30_000,

    showsBackgroundLocationIndicator:
      true,

    foregroundService: {
      notificationTitle:
        "Safety Monitoring Active",

      notificationBody:
        "Your location is monitored for safety.",
    },
  };

// ─── Runtime cache refresh ───────────────────────────────────────────────────

async function refreshRuntimeCaches(
  userId: string,
  source: string,
): Promise<void> {
  console.log(
    `▶️ refreshRuntimeCaches: ${source}`,
  );

  try {
    await warmLocationCaches(
      userId,
    );

    console.log(
      `✅ Location safety caches refreshed: ${source}`,
    );
  } catch (error) {
    logErr(
      `${source} safety-cache refresh error`,
      error,
    );
  }

  try {
    const { data, error } =
      await supabase.auth
        .getSession();

    if (error) {
      console.log(
        `⚠️ ${source} getSession error:`,
        error.message,
      );

      return;
    }

    if (!data.session) {
      console.log(
        `⚠️ ${source}: no Supabase session available`,
      );

      return;
    }

    await cacheAccessTokenFromSession(
      data.session,
    );

    console.log(
      `✅ Access token cache refreshed: ${source}`,
    );
  } catch (error) {
    logErr(
      `${source} token-cache refresh error`,
      error,
    );
  }
}

// ─── Internal tracking start ─────────────────────────────────────────────────

async function _startLocationUpdates(
  userId: string,
): Promise<boolean> {
  console.log(
    "▶️ _startLocationUpdates: start for",
    userId,
  );

  const foregroundGranted =
    await requestPermissionWithTimeout(
      () =>
        Location.getForegroundPermissionsAsync().then((p) => p.status === "granted" ? p : Location.requestForegroundPermissionsAsync()),

      "Foreground location",
    );

  if (!foregroundGranted) {
    console.log(
      "❌ Foreground location permission not granted",
    );

    return false;
  }

  const backgroundGranted =
    await requestPermissionWithTimeout(
      () =>
        Location.getBackgroundPermissionsAsync().then((p) => p.status === "granted" ? p : Location.requestBackgroundPermissionsAsync()),

      "Background location",
    );

  if (!backgroundGranted) {
    console.log(
      "❌ Background location permission not granted",
    );

    return false;
  }

  const notificationGranted =
    await ensureNotificationPermission();

  if (!notificationGranted) {
    console.log(
      "🚨 Notification permission is not granted. " +
        "Android may not protect the foreground location service, " +
        "so background tracking can become unreliable.",
    );
  }

  try {
    const {
      saveExpoPushToken,
    } = await import(
      "@/services/pushToken"
    );

    await saveExpoPushToken();

    console.log(
      "✅ Push token saved",
    );
  } catch (error) {
    logErr(
      "_startLocationUpdates push token error",
      error,
    );
  }

  void refreshRuntimeCaches(
    userId,
    "_startLocationUpdates",
  );

  try {
    console.log(
      "▶️ Calling Location.startLocationUpdatesAsync...",
    );

    await Location
      .startLocationUpdatesAsync(
        LOCATION_TASK,
        TRACKING_OPTIONS,
      );

    trackingStartedAt = Date.now();

    const actuallyStarted =
      await Location
        .hasStartedLocationUpdatesAsync(
          LOCATION_TASK,
        );

    console.log(
      "📍 Native tracking state after start:",
      {
        actuallyStarted,
      },
    );

    if (!actuallyStarted) {
      console.log(
        "❌ startLocationUpdatesAsync returned, but native tracking is inactive",
      );

      return false;
    }

    console.log(
      "✅ Location.startLocationUpdatesAsync succeeded",
    );

    return true;
  } catch (error) {
    logErr(
      "Location.startLocationUpdatesAsync failed",
      error,
    );

    return false;
  }
}

// ─── Stop confirmation ───────────────────────────────────────────────────────

async function waitUntilFullyStopped(
  timeoutMs = 5_000,
  pollIntervalMs = 250,
): Promise<boolean> {
  const startedAt =
    Date.now();

  while (
    Date.now() -
      startedAt <
    timeoutMs
  ) {
    try {
      const stillStarted =
        await Location
          .hasStartedLocationUpdatesAsync(
            LOCATION_TASK,
          );

      if (!stillStarted) {
        console.log(
          `✅ Tracking confirmed stopped after ${
            Date.now() -
            startedAt
          }ms`,
        );

        return true;
      }
    } catch (error) {
      logErr(
        "waitUntilFullyStopped status error",
        error,
      );

      return true;
    }

    await new Promise<void>(
      (resolve) => {
        setTimeout(
          resolve,
          pollIntervalMs,
        );
      },
    );
  }

  console.log(
    `⚠️ Tracking stop confirmation timed out after ${timeoutMs}ms`,
  );

  return false;
}

// ─── Internal tracking stop ──────────────────────────────────────────────────

async function stopLocationUpdatesInternal(): Promise<void> {
  try {
    const started =
      await Location
        .hasStartedLocationUpdatesAsync(
          LOCATION_TASK,
        );

    console.log(
      "📍 Native tracking active before stop:",
      started,
    );

    if (!started) {
      console.log(
        "ℹ️ Native background tracking already stopped",
      );

      return;
    }

    await Location
      .stopLocationUpdatesAsync(
        LOCATION_TASK,
      );

    console.log(
      "🛑 Background tracking stopped; waiting for OS confirmation",
    );

    await waitUntilFullyStopped();
  } catch (error) {
    logErr(
      "stopLocationUpdatesInternal error",
      error,
    );
  }
}

// ─── Stop tracking ───────────────────────────────────────────────────────────

export const stopBackgroundTracking =
  async (): Promise<void> => {
    return withTrackingMutex(
      "stopBackgroundTracking",

      async () => {
        console.log(
          "▶️ stopBackgroundTracking: called",
        );

        await stopLocationUpdatesInternal();

        foregroundServiceReconciledThisRuntime =
          false;
      },
    );
  };

// ─── Start tracking ──────────────────────────────────────────────────────────

export const startBackgroundTracking =
  async (
    userId: string,
  ): Promise<void> => {
    return withTrackingMutex(
      "startBackgroundTracking",

      async () => {
        console.log(
          "▶️ startBackgroundTracking: called for",
          userId,
        );

        try {
          await AsyncStorage.setItem(
            "CURRENT_USER_ID",
            userId,
          );

          const isTaskRegistered =
            await TaskManager
              .isTaskRegisteredAsync(
                LOCATION_TASK,
              );

          const isLocationTrackingActive =
            await Location
              .hasStartedLocationUpdatesAsync(
                LOCATION_TASK,
              );

          console.log(
            "📍 Tracking state:",
            {
              isTaskRegistered,
              isLocationTrackingActive,
              foregroundServiceReconciledThisRuntime,
            },
          );

          /*
           * If this runtime has already reconciled the service and Expo still
           * reports native tracking as active, do not restart it again.
           */
          if (
            isLocationTrackingActive &&
            foregroundServiceReconciledThisRuntime
          ) {
            console.log(
              "✅ Native foreground location service already reconciled in this runtime",
            );

            await refreshRuntimeCaches(
              userId,
              "startBackgroundTracking-active",
            );

            return;
          }

          /*
           * On a fresh JavaScript runtime, Expo's stored registration may say
           * location updates are active even though Android's foreground
           * service and persistent notification no longer exist.
           *
           * Recreate the service while the app is open.
           */
          foregroundServiceReconciledThisRuntime =
            true;

          if (
            isLocationTrackingActive
          ) {
            console.log(
              "🔄 Fresh JS runtime — recreating foreground location service",
            );

            await stopLocationUpdatesInternal();
          } else {
            console.log(
              isTaskRegistered
                ? "⚠️ Task registered but native tracking inactive — starting foreground service"
                : "ℹ️ Location task not registered or active — starting foreground service",
            );
          }

          await AsyncStorage.multiRemove(
            [
              "GEOFENCE_BREACHED",
              "LEFT_HOME",
            ],
          );

          const started =
            await _startLocationUpdates(
              userId,
            );

          if (!started) {
            foregroundServiceReconciledThisRuntime =
              false;
          }

          console.log(
            started
              ? `✅ Foreground location service recreated for user: ${userId}`
              : `❌ Foreground location service recreation failed for user: ${userId}`,
          );
        } catch (error) {
          foregroundServiceReconciledThisRuntime =
            false;

          logErr(
            "startBackgroundTracking error",
            error,
          );
        }
      },
    );
  };

// ─── Force restart ───────────────────────────────────────────────────────────

export const forceRestartTracking =
  async (
    userId: string,
  ): Promise<void> => {
    return withTrackingMutex(
      "forceRestartTracking",

      async () => {
        console.log(
          "🔄 forceRestartTracking: called for",
          userId,
        );

        await stopLocationUpdatesInternal();

        await AsyncStorage.multiRemove(
          [
            "GEOFENCE_BREACHED",
            "LEFT_HOME",

            // Old network-first throttle key.
            "LAST_SAVED_AT",

            // Local-first timing keys.
            "LAST_LOCAL_CAPTURE_AT",
            "LAST_REMOTE_SYNC_ATTEMPT_AT",
            "LAST_BREACH_SYNC_ATTEMPT_AT",
            "LAST_REMOTE_SYNC_SUCCESS_AT",
            "LAST_BREACH_SYNC_SUCCESS_AT",

            // Alert cooldowns.
            "ZONE_ALERT_LAST_SENT",
            "HOME_ALERT_LAST_SENT",
          ],
        );

        /*
         * Do not delete the safety caches here.
         * They remain the last-known-good safe-zone/home configuration
         * if the network refresh fails during restart.
         */

        await AsyncStorage.setItem(
          "CURRENT_USER_ID",
          userId,
        );

        const started =
          await _startLocationUpdates(
            userId,
          );

        foregroundServiceReconciledThisRuntime =
          started;

        console.log(
          started
            ? `✅ Background tracking force restarted for user: ${userId}`
            : "❌ Force restart failed — check logs above",
        );
      },
    );
  };

// ─── Safety-cache invalidation ───────────────────────────────────────────────

export const invalidateLocationCache =
  async (): Promise<void> => {
    console.log(
      "▶️ invalidateLocationCache: called",
    );

    try {
      await AsyncStorage.multiRemove(
        [
          "CACHED_SAFE_ZONES",
          "CACHED_ZONES_AT",
          "CACHED_HOME_LOCATION",
          "CACHED_HOME_AT",
        ],
      );

      console.log(
        "🗑️ Location safety cache invalidated",
      );
    } catch (error) {
      logErr(
        "invalidateLocationCache error",
        error,
      );
    }
  };

// ─── Tracking health ─────────────────────────────────────────────────────────

let healthCheckInFlight =
  false;

let lastHealthCheckAt =
  0;

const HEALTH_CHECK_COOLDOWN_MS =
  30_000;

export const ensureTrackingHealthy =
  async (
    userId: string,
  ): Promise<void> => {
    const now =
      Date.now();

    if (
      now -
        lastHealthCheckAt <
      HEALTH_CHECK_COOLDOWN_MS
    ) {
      console.log(
        `⏩ ensureTrackingHealthy skipped — last check was ${Math.round(
          (now -
            lastHealthCheckAt) /
            1000,
        )} s ago (cooldown)`,
      );

      return;
    }

    if (healthCheckInFlight) {
      console.log(
        "⏩ ensureTrackingHealthy already in-flight",
      );

      return;
    }

    healthCheckInFlight =
      true;

    lastHealthCheckAt =
      now;

    console.log(
      "▶️ ensureTrackingHealthy: checking for",
      userId,
    );

    try {
      await ensureNotificationPermission();

      const [
        lastLocationRaw,
        lastLocalCaptureRaw,
        lastRemoteSuccessRaw,
      ] =
        await AsyncStorage.multiGet(
          [
            "LAST_LOCATION",
            "LAST_LOCAL_CAPTURE_AT",
            "LAST_REMOTE_SYNC_SUCCESS_AT",
          ],
        );

      let lastLocation: {
        timestamp?: string;
      } | null = null;

      if (lastLocationRaw[1]) {
        try {
          lastLocation =
            JSON.parse(
              lastLocationRaw[1],
            );
        } catch (error) {
          logErr(
            "Invalid LAST_LOCATION JSON",
            error,
          );
        }
      }

      const lastCallbackTimestamp =
        lastLocation?.timestamp
          ? new Date(
              lastLocation.timestamp,
            ).getTime()
          : 0;

      const callbackStaleness =
        lastCallbackTimestamp
          ? Date.now() -
            lastCallbackTimestamp
          : Number.POSITIVE_INFINITY;

      const lastLocalCaptureAt =
        Number(
          lastLocalCaptureRaw[1] ??
            0,
        );

      const lastRemoteSuccessAt =
        Number(
          lastRemoteSuccessRaw[1] ??
            0,
        );

      const isTaskRegistered =
        await TaskManager
          .isTaskRegisteredAsync(
            LOCATION_TASK,
          );

      const isLocationTrackingActive =
        await Location
          .hasStartedLocationUpdatesAsync(
            LOCATION_TASK,
          );

      console.log(
        "📍 Tracking health state:",
        {
          isTaskRegistered,
          isLocationTrackingActive,
          foregroundServiceReconciledThisRuntime,

          callbackStalenessSeconds:
            Number.isFinite(
              callbackStaleness,
            )
              ? Math.round(
                  callbackStaleness /
                    1000,
                )
              : null,

          lastLocalCaptureAgeSeconds:
            lastLocalCaptureAt
              ? Math.round(
                  (Date.now() -
                    lastLocalCaptureAt) /
                    1000,
                )
              : null,

          lastRemoteSuccessAgeSeconds:
            lastRemoteSuccessAt
              ? Math.round(
                  (Date.now() -
                    lastRemoteSuccessAt) /
                    1000,
                )
              : null,
        },
      );

      if (
        !isLocationTrackingActive
      ) {
        console.log(
          isTaskRegistered
            ? "⚠️ Task registered but native location tracking inactive — restarting"
            : "⚠️ Task and native tracking inactive — starting",
        );

        await forceRestartTracking(
          userId,
        );

        return;
      }

      if (
        (Number.isFinite(callbackStaleness)
          ? callbackStaleness
          : Date.now() - trackingStartedAt) > STALE_THRESHOLD_MS
      ) {
        console.log(
          `⚠️ Tracking callback stale (${Math.round(
            callbackStaleness /
              1000,
          )}s) — restarting`,
        );

        await forceRestartTracking(
          userId,
        );

        return;
      }

      console.log(
        `✅ Tracking healthy — last callback ${Math.round(
          callbackStaleness /
            1000,
        )}s ago`,
      );
    } catch (error) {
      logErr(
        "ensureTrackingHealthy error",
        error,
      );
    } finally {
      healthCheckInFlight =
        false;
    }
  };