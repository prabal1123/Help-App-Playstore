import {
  getLatestPendingLocalEntry,
  markLocalEntrySynced,
  markLocalEntrySyncFailed,
} from "@/lib/localLocationLog";
import { supabase } from "@/supabase/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";

// ─── Constants ───────────────────────────────────────────────────────────────

const CACHED_ACCESS_TOKEN_KEY =
  "CACHED_SUPABASE_ACCESS_TOKEN";

const CACHED_ACCESS_TOKEN_AT_KEY =
  "CACHED_SUPABASE_ACCESS_TOKEN_AT";

const CACHED_ACCESS_TOKEN_EXPIRES_AT_KEY =
  "CACHED_SUPABASE_ACCESS_TOKEN_EXPIRES_AT";

const CACHED_REFRESH_TOKEN_KEY =
  "CACHED_SUPABASE_REFRESH_TOKEN";

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL as string;

const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string;

const REST_REQUEST_TIMEOUT_MS = 8_000;
const TOKEN_REFRESH_TIMEOUT_MS = 10_000;

// ─── Native wake lock ────────────────────────────────────────────────────────

type WakeLockModuleType = {
  acquire: () => Promise<unknown>;
  release: () => Promise<unknown>;
};

const WakeLockModule = NativeModules.WakeLockModule as
  | WakeLockModuleType
  | undefined;

async function acquireWakeLockSafe(): Promise<boolean> {
  if (
    Platform.OS !== "android" ||
    !WakeLockModule
  ) {
    return false;
  }

  try {
    await WakeLockModule.acquire();
    return true;
  } catch (error) {
    logErr("acquireWakeLockSafe", error);
    return false;
  }
}

async function releaseWakeLockSafe(): Promise<void> {
  if (
    Platform.OS !== "android" ||
    !WakeLockModule
  ) {
    return;
  }

  try {
    await WakeLockModule.release();
  } catch (error) {
    logErr("releaseWakeLockSafe", error);
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

type UploadAttempt =
  | "initial"
  | "auth_retry";

type UploadFailureCode =
  | "missing_config"
  | "missing_token"
  | "network_error"
  | "timeout"
  | "aborted"
  | "send_error"
  | "http_error"
  | "unknown_error";

type UploadSuccess = {
  ok: true;
  status: number;
};

type UploadFailure = {
  ok: false;
  code: UploadFailureCode;
  reason: string;
  status?: number;
};

type UploadResult =
  | UploadSuccess
  | UploadFailure;

type TokenRefreshSuccess = {
  ok: true;
  accessToken: string;
  refreshToken: string;
  expiresAt?: number;
};

type TokenRefreshFailure = {
  ok: false;
  reason: string;
  timedOut?: boolean;
};

type TokenRefreshResult =
  | TokenRefreshSuccess
  | TokenRefreshFailure;

export type LocationSyncResult = {
  outcome:
    | "synced"
    | "failed"
    | "skipped";
  reason: string;
  entryId?: string;
  recordedAt?: string;
  httpStatus?: number;
};

type PendingLocationEntry = {
  id: string;

  userId?: string;
  user_id?: string;

  latitude?: number;
  lat?: number;

  longitude?: number;
  lng?: number;

  recordedAt?: string;
  recorded_at?: string;
};

type NormalizedPendingEntry = {
  id: string;
  userId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
};

// ─── Shared guards ───────────────────────────────────────────────────────────

let syncInProgress = false;

let refreshInProgress:
  | Promise<TokenRefreshResult>
  | null = null;

let syncSequence = 0;

// ─── Logging helpers ─────────────────────────────────────────────────────────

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

function errorMessage(
  error: unknown,
): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function responsePreview(
  value: string | null | undefined,
): string | null {
  const trimmed =
    value?.trim();

  if (!trimmed) {
    return null;
  }

  return trimmed.slice(0, 500);
}

function normalizePendingEntry(
  raw: PendingLocationEntry,
  requestedUserId: string,
): NormalizedPendingEntry | null {
  const userId =
    raw.userId ??
    raw.user_id ??
    requestedUserId;

  const latitude = Number(
    raw.latitude ??
      raw.lat,
  );

  const longitude = Number(
    raw.longitude ??
      raw.lng,
  );

  const recordedAt =
    raw.recordedAt ??
    raw.recorded_at;

  if (
    !raw.id ||
    !userId ||
    !recordedAt ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }

  return {
    id: raw.id,
    userId,
    latitude,
    longitude,
    recordedAt,
  };
}

// ─── Cached auth tokens ──────────────────────────────────────────────────────

type CacheableSession = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  token_type?: string;
  user?: unknown;
};

type AuthTokenResponse = CacheableSession & {
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
};

/**
 * Cache both access and refresh tokens for the background worker.
 *
 * The expiry comparison prevents an older Supabase session loaded during a
 * later app start from overwriting a newer token pair that was refreshed by
 * the background XHR path.
 */
export async function cacheAccessTokenFromSession(
  session: CacheableSession | null,
): Promise<void> {
  try {
    if (!session?.access_token) {
      console.log(
        "⚠️ cacheAccessTokenFromSession: no access token supplied",
      );

      return;
    }

    const existingExpiresAtRaw =
      await AsyncStorage.getItem(
        CACHED_ACCESS_TOKEN_EXPIRES_AT_KEY,
      );

    const existingExpiresAt = Number(
      existingExpiresAtRaw ?? 0,
    );

    const incomingExpiresAt = Number(
      session.expires_at ?? 0,
    );

    if (
      existingExpiresAt > 0 &&
      incomingExpiresAt > 0 &&
      existingExpiresAt > incomingExpiresAt
    ) {
      console.log(
        "⏩ cacheAccessTokenFromSession: older session ignored",
        {
          existingExpiresAt,
          incomingExpiresAt,
        },
      );

      return;
    }

    const items: [string, string][] = [
      [
        CACHED_ACCESS_TOKEN_KEY,
        session.access_token,
      ],
      [
        CACHED_ACCESS_TOKEN_AT_KEY,
        String(Date.now()),
      ],
    ];

    if (incomingExpiresAt > 0) {
      items.push([
        CACHED_ACCESS_TOKEN_EXPIRES_AT_KEY,
        String(incomingExpiresAt),
      ]);
    }

    if (session.refresh_token) {
      items.push([
        CACHED_REFRESH_TOKEN_KEY,
        session.refresh_token,
      ]);
    }

    await AsyncStorage.multiSet(
      items,
    );

    console.log(
      "🔐 cacheAccessTokenFromSession: token cached",
      {
        refreshTokenCached:
          !!session.refresh_token,
        expiresAt:
          incomingExpiresAt || null,
      },
    );
  } catch (error) {
    logErr(
      "cacheAccessTokenFromSession",
      error,
    );
  }
}

async function readCachedAccessToken(
  syncId: string,
): Promise<string | null> {
  console.log(
    `[${syncId}] TOKEN_READ_START`,
  );

  try {
    const [
      tokenResult,
      tokenAtResult,
      expiresAtResult,
    ] = await AsyncStorage.multiGet([
      CACHED_ACCESS_TOKEN_KEY,
      CACHED_ACCESS_TOKEN_AT_KEY,
      CACHED_ACCESS_TOKEN_EXPIRES_AT_KEY,
    ]);

    const token =
      tokenResult[1];

    const tokenAt = Number(
      tokenAtResult[1] ?? 0,
    );

    const expiresAt = Number(
      expiresAtResult[1] ?? 0,
    );

    console.log(
      `[${syncId}] TOKEN_READ_COMPLETE`,
      {
        tokenFound: !!token,
        tokenAgeMs:
          token && tokenAt
            ? Date.now() - tokenAt
            : null,
        expiresAt:
          expiresAt || null,
      },
    );

    return token;
  } catch (error) {
    logErr(
      `[${syncId}] TOKEN_READ_FAILED`,
      error,
    );

    return null;
  }
}

async function readCachedRefreshToken(
  syncId: string,
): Promise<string | null> {
  console.log(
    `[${syncId}] REFRESH_TOKEN_READ_START`,
  );

  try {
    const refreshToken =
      await AsyncStorage.getItem(
        CACHED_REFRESH_TOKEN_KEY,
      );

    console.log(
      `[${syncId}] REFRESH_TOKEN_READ_COMPLETE`,
      {
        refreshTokenFound:
          !!refreshToken,
      },
    );

    return refreshToken;
  } catch (error) {
    logErr(
      `[${syncId}] REFRESH_TOKEN_READ_FAILED`,
      error,
    );

    return null;
  }
}

/**
 * Clear only the stale access token. Keep the refresh token so the background
 * worker can obtain a new access token without opening the app.
 */
async function clearCachedAccessToken(
  syncId: string,
): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      CACHED_ACCESS_TOKEN_KEY,
      CACHED_ACCESS_TOKEN_AT_KEY,
    ]);

    console.log(
      `[${syncId}] STALE_TOKEN_CLEARED`,
    );
  } catch (error) {
    logErr(
      `[${syncId}] STALE_TOKEN_CLEAR_FAILED`,
      error,
    );
  }
}

async function clearAllCachedAuthTokens(
  syncId: string,
): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      CACHED_ACCESS_TOKEN_KEY,
      CACHED_ACCESS_TOKEN_AT_KEY,
      CACHED_ACCESS_TOKEN_EXPIRES_AT_KEY,
      CACHED_REFRESH_TOKEN_KEY,
    ]);

    console.log(
      `[${syncId}] ALL_CACHED_AUTH_TOKENS_CLEARED`,
    );
  } catch (error) {
    logErr(
      `[${syncId}] AUTH_TOKEN_CLEAR_FAILED`,
      error,
    );
  }
}

// ─── Native XHR token refresh ────────────────────────────────────────────────

/**
 * Refreshes the Supabase session through the Auth REST endpoint using native
 * XMLHttpRequest. This avoids supabase.auth.refreshSession() inside the
 * background worker, because that promise was observed hanging indefinitely.
 *
 * XHR's native timeout guarantees this function settles and allows the sync
 * guard to be released.
 */
async function performTokenRefresh(
  syncId: string,
): Promise<TokenRefreshResult> {
  const startedAt =
    Date.now();

  let wakeLockHeld = false;

  console.log(
    `[${syncId}] TOKEN_REFRESH_START`,
  );

  try {
    if (
      !SUPABASE_URL ||
      !SUPABASE_ANON_KEY
    ) {
      const reason =
        "Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY";

      console.log(
        `[${syncId}] TOKEN_REFRESH_FAILED`,
        {
          reason,
        },
      );

      return {
        ok: false,
        reason,
      };
    }

    const refreshToken =
      await readCachedRefreshToken(
        syncId,
      );

    if (!refreshToken) {
      const reason =
        "No cached Supabase refresh token";

      console.log(
        `[${syncId}] TOKEN_REFRESH_FAILED`,
        {
          reason,
        },
      );

      return {
        ok: false,
        reason,
      };
    }

    wakeLockHeld =
      await acquireWakeLockSafe();

    console.log(
      `[${syncId}] TOKEN_REFRESH_WAKE_LOCK`,
      {
        acquired: wakeLockHeld,
      },
    );

    const result =
      await new Promise<TokenRefreshResult>(
        (resolve) => {
          const xhr =
            new XMLHttpRequest();

          let settled = false;

          const finish = (
            value: TokenRefreshResult,
          ): void => {
            if (settled) {
              return;
            }

            settled = true;
            resolve(value);
          };

          const endpoint =
            `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/token?grant_type=refresh_token`;

          console.log(
            `[${syncId}] TOKEN_REFRESH_XHR_PREPARE`,
            {
              timeoutMs:
                TOKEN_REFRESH_TIMEOUT_MS,
            },
          );

          xhr.open(
            "POST",
            endpoint,
            true,
          );

          xhr.timeout =
            TOKEN_REFRESH_TIMEOUT_MS;

          xhr.setRequestHeader(
            "Content-Type",
            "application/json",
          );

          xhr.setRequestHeader(
            "apikey",
            SUPABASE_ANON_KEY,
          );

          xhr.setRequestHeader(
            "Authorization",
            `Bearer ${SUPABASE_ANON_KEY}`,
          );

          xhr.onload = () => {
            void (async () => {
              const status =
                xhr.status;

              const preview =
                responsePreview(
                  xhr.responseText,
                );

              console.log(
                `[${syncId}] TOKEN_REFRESH_XHR_LOAD`,
                {
                  status,
                  durationMs:
                    Date.now() -
                    startedAt,
                  responsePreview:
                    preview,
                },
              );

              let payload:
                | AuthTokenResponse
                | null = null;

              if (xhr.responseText) {
                try {
                  payload =
                    JSON.parse(
                      xhr.responseText,
                    ) as AuthTokenResponse;
                } catch (error) {
                  const reason =
                    `Invalid token refresh response: ${errorMessage(error)}`;

                  console.log(
                    `[${syncId}] TOKEN_REFRESH_FAILED`,
                    {
                      status,
                      reason,
                    },
                  );

                  finish({
                    ok: false,
                    reason,
                  });

                  return;
                }
              }

              if (
                status < 200 ||
                status >= 300
              ) {
                const reason =
                  payload?.error_description ??
                  payload?.message ??
                  payload?.msg ??
                  payload?.error ??
                  `Auth refresh HTTP ${status}: ${preview ?? "no response body"}`;

                console.log(
                  `[${syncId}] TOKEN_REFRESH_FAILED`,
                  {
                    status,
                    reason,
                  },
                );

                if (
                  status === 400 ||
                  status === 401
                ) {
                  await clearAllCachedAuthTokens(
                    syncId,
                  );
                }

                finish({
                  ok: false,
                  reason,
                });

                return;
              }

              const accessToken =
                payload?.access_token;

              const rotatedRefreshToken =
                payload?.refresh_token;

              if (
                !accessToken ||
                !rotatedRefreshToken
              ) {
                const reason =
                  "Token refresh response did not include both access_token and refresh_token";

                console.log(
                  `[${syncId}] TOKEN_REFRESH_FAILED`,
                  {
                    status,
                    reason,
                  },
                );

                finish({
                  ok: false,
                  reason,
                });

                return;
              }

              const expiresAt =
                Number(
                  payload?.expires_at ??
                    0,
                ) ||
                Math.floor(
                  Date.now() / 1000,
                ) +
                  Number(
                    payload?.expires_in ??
                      3600,
                  );

              await cacheAccessTokenFromSession({
                access_token:
                  accessToken,
                refresh_token:
                  rotatedRefreshToken,
                expires_at:
                  expiresAt,
                expires_in:
                  payload?.expires_in,
                token_type:
                  payload?.token_type,
                user:
                  payload?.user,
              });

              console.log(
                `[${syncId}] SESSION_TOKEN_CACHE_UPDATED`,
                {
                  expiresAt,
                },
              );

              /*
               * Keep the Supabase client session in sync, but never await this
               * inside the background worker. Even if the client call hangs,
               * the native-XHR refresh and location sync are not blocked.
               */
              void supabase.auth
                .setSession({
                  access_token:
                    accessToken,
                  refresh_token:
                    rotatedRefreshToken,
                })
                .then(({ error }) => {
                  if (error) {
                    console.log(
                      `[${syncId}] SUPABASE_CLIENT_SESSION_UPDATE_FAILED`,
                      {
                        reason:
                          error.message,
                      },
                    );
                  } else {
                    console.log(
                      `[${syncId}] SUPABASE_CLIENT_SESSION_UPDATE_STARTED`,
                    );
                  }
                })
                .catch((error) => {
                  logErr(
                    `[${syncId}] SUPABASE_CLIENT_SESSION_UPDATE_ERROR`,
                    error,
                  );
                });

              console.log(
                `[${syncId}] TOKEN_REFRESH_SUCCESS`,
                {
                  durationMs:
                    Date.now() -
                    startedAt,
                  expiresAt,
                },
              );

              finish({
                ok: true,
                accessToken,
                refreshToken:
                  rotatedRefreshToken,
                expiresAt,
              });
            })();
          };

          xhr.onerror = () => {
            const reason =
              responsePreview(
                xhr.responseText,
              ) ??
              "Native XHR token refresh network error";

            console.log(
              `[${syncId}] TOKEN_REFRESH_XHR_ERROR`,
              {
                durationMs:
                  Date.now() -
                  startedAt,
                reason,
              },
            );

            finish({
              ok: false,
              reason,
            });
          };

          xhr.ontimeout = () => {
            const reason =
              `Native XHR token refresh timed out after ${TOKEN_REFRESH_TIMEOUT_MS}ms`;

            console.log(
              `[${syncId}] TOKEN_REFRESH_XHR_TIMEOUT`,
              {
                timeoutMs:
                  TOKEN_REFRESH_TIMEOUT_MS,
                durationMs:
                  Date.now() -
                  startedAt,
              },
            );

            finish({
              ok: false,
              reason,
              timedOut: true,
            });
          };

          xhr.onabort = () => {
            const reason =
              "Native XHR token refresh aborted";

            console.log(
              `[${syncId}] TOKEN_REFRESH_XHR_ABORT`,
              {
                durationMs:
                  Date.now() -
                  startedAt,
              },
            );

            finish({
              ok: false,
              reason,
            });
          };

          console.log(
            `[${syncId}] TOKEN_REFRESH_XHR_SEND`,
            {
              timeoutMs:
                TOKEN_REFRESH_TIMEOUT_MS,
            },
          );

          try {
            xhr.send(
              JSON.stringify({
                refresh_token:
                  refreshToken,
              }),
            );
          } catch (error) {
            const reason =
              errorMessage(error);

            console.log(
              `[${syncId}] TOKEN_REFRESH_XHR_SEND_FAILED`,
              {
                reason,
              },
            );

            finish({
              ok: false,
              reason,
            });
          }
        },
      );

    return result;
  } catch (error) {
    const reason =
      errorMessage(error);

    console.log(
      `[${syncId}] TOKEN_REFRESH_FAILED`,
      {
        durationMs:
          Date.now() -
          startedAt,
        reason,
      },
    );

    return {
      ok: false,
      reason,
    };
  } finally {
    if (wakeLockHeld) {
      await releaseWakeLockSafe();
    }

    console.log(
      `[${syncId}] TOKEN_REFRESH_WAKE_LOCK_RELEASED`,
      {
        held:
          wakeLockHeld,
      },
    );
  }
}

async function refreshAccessToken(
  syncId: string,
): Promise<TokenRefreshResult> {
  if (refreshInProgress) {
    console.log(
      `[${syncId}] TOKEN_REFRESH_JOIN_EXISTING`,
    );

    return refreshInProgress;
  }

  const startedAt =
    Date.now();

  const activeRefresh =
    performTokenRefresh(
      syncId,
    );

  refreshInProgress =
    activeRefresh;

  try {
    return await activeRefresh;
  } finally {
    if (
      refreshInProgress ===
      activeRefresh
    ) {
      refreshInProgress =
        null;
    }

    console.log(
      `[${syncId}] TOKEN_REFRESH_GUARD_RELEASED`,
      {
        totalDurationMs:
          Date.now() -
          startedAt,
      },
    );
  }
}

// ─── Native XHR upload ───────────────────────────────────────────────────────

async function uploadLocationViaRestApi(
  entry: NormalizedPendingEntry,
  syncId: string,
  attempt: UploadAttempt,
): Promise<UploadResult> {
  const startedAt =
    Date.now();

  console.log(
    `[${syncId}] XHR_PREPARE`,
    {
      attempt,
      userId: entry.userId,
      latitude:
        entry.latitude,
      longitude:
        entry.longitude,
      recordedAt:
        entry.recordedAt,
    },
  );

  if (
    !SUPABASE_URL ||
    !SUPABASE_ANON_KEY
  ) {
    return {
      ok: false,
      code: "missing_config",
      reason:
        "Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY",
    };
  }

  const token =
    await readCachedAccessToken(
      syncId,
    );

  if (!token) {
    return {
      ok: false,
      code: "missing_token",
      reason:
        "No cached Supabase access token",
    };
  }

  let wakeLockHeld = false;

  try {
    wakeLockHeld =
      await acquireWakeLockSafe();

    console.log(
      `[${syncId}] WAKE_LOCK_ACQUIRED`,
      {
        attempt,
        acquired:
          wakeLockHeld,
      },
    );

    const result =
      await new Promise<UploadResult>(
        (resolve) => {
          const xhr =
            new XMLHttpRequest();

          let settled =
            false;

          const finish = (
            value: UploadResult,
          ): void => {
            if (settled) {
              return;
            }

            settled = true;
            resolve(value);
          };

          xhr.open(
            "POST",
            `${SUPABASE_URL}/rest/v1/help_app_user_locations`,
            true,
          );

          xhr.timeout =
            REST_REQUEST_TIMEOUT_MS;

          xhr.setRequestHeader(
            "Content-Type",
            "application/json",
          );

          xhr.setRequestHeader(
            "apikey",
            SUPABASE_ANON_KEY,
          );

          xhr.setRequestHeader(
            "Authorization",
            `Bearer ${token}`,
          );

          xhr.setRequestHeader(
            "Prefer",
            "return=minimal",
          );

          xhr.onload = () => {
            const status =
              xhr.status;

            const preview =
              responsePreview(
                xhr.responseText,
              );

            console.log(
              `[${syncId}] XHR_LOAD`,
              {
                attempt,
                status,
                durationMs:
                  Date.now() -
                  startedAt,
                responsePreview:
                  preview,
              },
            );

            if (
              status >= 200 &&
              status < 300
            ) {
              finish({
                ok: true,
                status,
              });

              return;
            }

            finish({
              ok: false,
              code: "http_error",
              status,
              reason:
                `HTTP ${status}: ${
                  preview ??
                  "no response body"
                }`,
            });
          };

          xhr.onerror = () => {
            const preview =
              responsePreview(
                xhr.responseText,
              );

            console.log(
              `[${syncId}] XHR_ERROR`,
              {
                attempt,
                durationMs:
                  Date.now() -
                  startedAt,
                responsePreview:
                  preview,
              },
            );

            finish({
              ok: false,
              code: "network_error",
              reason:
                preview ??
                "Native XHR network error",
            });
          };

          xhr.ontimeout = () => {
            console.log(
              `[${syncId}] XHR_TIMEOUT`,
              {
                attempt,
                timeoutMs:
                  REST_REQUEST_TIMEOUT_MS,
                durationMs:
                  Date.now() -
                  startedAt,
              },
            );

            finish({
              ok: false,
              code: "timeout",
              reason:
                `XHR timed out after ${REST_REQUEST_TIMEOUT_MS}ms`,
            });
          };

          xhr.onabort = () => {
            console.log(
              `[${syncId}] XHR_ABORT`,
              {
                attempt,
                durationMs:
                  Date.now() -
                  startedAt,
              },
            );

            finish({
              ok: false,
              code: "aborted",
              reason:
                "XHR request aborted",
            });
          };

          console.log(
            `[${syncId}] XHR_SEND`,
            {
              attempt,
              recordedAt:
                entry.recordedAt,
              timeoutMs:
                REST_REQUEST_TIMEOUT_MS,
            },
          );

          try {
            xhr.send(
              JSON.stringify({
                user_id:
                  entry.userId,
                lat:
                  entry.latitude,
                lng:
                  entry.longitude,
                is_home: false,
                is_live: false,
                recorded_at:
                  entry.recordedAt,
              }),
            );
          } catch (error) {
            const reason =
              errorMessage(error);

            console.log(
              `[${syncId}] XHR_SEND_FAILED`,
              {
                attempt,
                reason,
              },
            );

            finish({
              ok: false,
              code: "send_error",
              reason,
            });
          }
        },
      );

    return result;
  } catch (error) {
    return {
      ok: false,
      code: "unknown_error",
      reason:
        errorMessage(error),
    };
  } finally {
    if (wakeLockHeld) {
      await releaseWakeLockSafe();
    }

    console.log(
      `[${syncId}] WAKE_LOCK_RELEASED`,
      {
        attempt,
      },
    );

    console.log(
      `[${syncId}] XHR_ATTEMPT_COMPLETE`,
      {
        attempt,
        totalDurationMs:
          Date.now() -
          startedAt,
      },
    );
  }
}

// ─── Upload with one auth retry ──────────────────────────────────────────────

async function uploadWithSingleAuthRetry(
  entry: NormalizedPendingEntry,
  syncId: string,
): Promise<UploadResult> {
  console.log(
    `[${syncId}] INITIAL_UPLOAD_START`,
  );

  const initial =
    await uploadLocationViaRestApi(
      entry,
      syncId,
      "initial",
    );

  if (initial.ok) {
    console.log(
      `[${syncId}] INITIAL_UPLOAD_SUCCESS`,
      {
        status:
          initial.status,
      },
    );

    return initial;
  }

  console.log(
    `[${syncId}] INITIAL_UPLOAD_FAILED`,
    initial,
  );

  const requiresAuthRetry =
    initial.code ===
      "missing_token" ||
    (
      initial.code ===
        "http_error" &&
      initial.status === 401
    );

  if (!requiresAuthRetry) {
    return initial;
  }

  if (
    initial.code ===
    "missing_token"
  ) {
    console.log(
      `[${syncId}] AUTH_RETRY_REQUIRED_MISSING_TOKEN`,
    );
  } else {
    console.log(
      `[${syncId}] AUTH_RETRY_REQUIRED_401`,
    );
  }

  await clearCachedAccessToken(
    syncId,
  );

  const refresh =
    await refreshAccessToken(
      syncId,
    );

  if (!refresh.ok) {
    console.log(
      `[${syncId}] AUTH_RETRY_REFRESH_FAILED`,
      {
        reason:
          refresh.reason,
        timedOut:
          refresh.timedOut ??
          false,
      },
    );

    return {
      ok: false,
      code: "missing_token",
      reason:
        `Token refresh failed: ${refresh.reason}`,
    };
  }

  console.log(
    `[${syncId}] AUTH_RETRY_UPLOAD_START`,
  );

  const retry =
    await uploadLocationViaRestApi(
      entry,
      syncId,
      "auth_retry",
    );

  if (retry.ok) {
    console.log(
      `[${syncId}] AUTH_RETRY_UPLOAD_SUCCESS`,
      {
        status:
          retry.status,
      },
    );

    return retry;
  }

  console.log(
    `[${syncId}] AUTH_RETRY_UPLOAD_FAILED`,
    retry,
  );

  if (
    retry.code ===
      "http_error" &&
    retry.status === 401
  ) {
    await clearCachedAccessToken(
      syncId,
    );
  }

  return retry;
}

// ─── Public sync entry point ─────────────────────────────────────────────────

export async function syncLatestPendingLocation(
  userId: string,
  callbackId?: string,
): Promise<LocationSyncResult> {
  const normalizedCallbackId =
    callbackId
      ?.replace(/^\[?BG:/, "")
      .replace(/\]?$/, "");

  const syncId =
    normalizedCallbackId
      ? `SYNC:${normalizedCallbackId}`
      : `SYNC:${Date.now()}-${++syncSequence}`;

  const startedAt =
    Date.now();

  console.log(
    `[${syncId}] LATEST_PENDING_QUERY_START`,
    {
      userId,
    },
  );

  if (syncInProgress) {
    console.log(
      `[${syncId}] SYNC_SKIPPED_ALREADY_IN_PROGRESS`,
    );

    return {
      outcome: "skipped",
      reason:
        "A location sync is already in progress",
    };
  }

  syncInProgress = true;

  console.log(
    `[${syncId}] SYNC_GUARD_ACQUIRED`,
  );

  let entryId:
    | string
    | undefined;

  let recordedAt:
    | string
    | undefined;

  try {
    const rawEntry =
      (await getLatestPendingLocalEntry(
        userId,
      )) as PendingLocationEntry | null;

    if (!rawEntry) {
      console.log(
        `[${syncId}] NO_PENDING_LOCATION`,
      );

      return {
        outcome: "skipped",
        reason:
          "No pending local location found",
      };
    }

    const entry =
      normalizePendingEntry(
        rawEntry,
        userId,
      );

    if (!entry) {
      const reason =
        "Pending SQLite row has invalid or missing fields";

      console.log(
        `[${syncId}] INVALID_PENDING_LOCATION`,
        {
          entryId:
            rawEntry.id,
          reason,
        },
      );

      try {
        await markLocalEntrySyncFailed(
          rawEntry.id,
          reason,
        );
      } catch (error) {
        logErr(
          `[${syncId}] SQLITE_MARK_FAILED_ERROR`,
          error,
        );
      }

      return {
        outcome: "failed",
        reason,
        entryId:
          rawEntry.id,
      };
    }

    entryId =
      entry.id;

    recordedAt =
      entry.recordedAt;

    console.log(
      `[${syncId}] SYNC_START`,
      {
        entryId:
          entry.id,
        recordedAt:
          entry.recordedAt,
        latitude:
          entry.latitude,
        longitude:
          entry.longitude,
      },
    );

    const upload =
      await uploadWithSingleAuthRetry(
        entry,
        syncId,
      );

    if (upload.ok) {
      console.log(
        `[${syncId}] SQLITE_MARK_SYNCED_START`,
        {
          entryId:
            entry.id,
        },
      );

      await markLocalEntrySynced(
        entry.id,
      );

      console.log(
        `[${syncId}] SQLITE_MARK_SYNCED_SUCCESS`,
        {
          entryId:
            entry.id,
        },
      );

      console.log(
        `[${syncId}] SYNC_SUCCESS`,
        {
          entryId:
            entry.id,
          recordedAt:
            entry.recordedAt,
          httpStatus:
            upload.status,
          totalDurationMs:
            Date.now() -
            startedAt,
        },
      );

      return {
        outcome: "synced",
        reason:
          "Latest pending location uploaded",
        entryId:
          entry.id,
        recordedAt:
          entry.recordedAt,
        httpStatus:
          upload.status,
      };
    }

    const failureReason =
      upload.reason;

    console.log(
      `[${syncId}] SQLITE_MARK_FAILED_START`,
      {
        entryId:
          entry.id,
        reason:
          failureReason,
      },
    );

    try {
      await markLocalEntrySyncFailed(
        entry.id,
        failureReason,
      );

      console.log(
        `[${syncId}] SQLITE_MARK_FAILED_SUCCESS`,
        {
          entryId:
            entry.id,
        },
      );
    } catch (error) {
      logErr(
        `[${syncId}] SQLITE_MARK_FAILED_ERROR`,
        error,
      );
    }

    console.log(
      `[${syncId}] SYNC_FAILED`,
      {
        entryId:
          entry.id,
        recordedAt:
          entry.recordedAt,
        httpStatus:
          upload.status ??
          null,
        reason:
          failureReason,
        totalDurationMs:
          Date.now() -
          startedAt,
      },
    );

    return {
      outcome: "failed",
      reason:
        failureReason,
      entryId:
        entry.id,
      recordedAt:
        entry.recordedAt,
      httpStatus:
        upload.status,
    };
  } catch (error) {
    const reason =
      errorMessage(error);

    logErr(
      `[${syncId}] SYNC_UNEXPECTED_ERROR`,
      error,
    );

    if (entryId) {
      try {
        await markLocalEntrySyncFailed(
          entryId,
          reason,
        );
      } catch (markError) {
        logErr(
          `[${syncId}] SQLITE_MARK_FAILED_AFTER_EXCEPTION`,
          markError,
        );
      }
    }

    console.log(
      `[${syncId}] SYNC_FAILED`,
      {
        entryId:
          entryId ??
          null,
        recordedAt:
          recordedAt ??
          null,
        reason,
        totalDurationMs:
          Date.now() -
          startedAt,
      },
    );

    return {
      outcome: "failed",
      reason,
      entryId,
      recordedAt,
    };
  } finally {
    syncInProgress = false;

    console.log(
      `[${syncId}] SYNC_GUARD_RELEASED`,
      {
        totalDurationMs:
          Date.now() -
          startedAt,
      },
    );
  }
}
