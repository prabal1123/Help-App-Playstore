
// import * as SQLite from "expo-sqlite";
// import * as Crypto from "expo-crypto";

// const DB_NAME = "app.db";
// const MAX_ENTRIES = 1000;

// let db: SQLite.SQLiteDatabase | null = null;

// function getDb(): SQLite.SQLiteDatabase {
//   if (!db) {
//     db = SQLite.openDatabaseSync(DB_NAME);
//   }

//   return db;
// }

// /**
//  * App start pe ek baar call karo.
//  */
// export function initLocalLocationLog(): void {
//   const database = getDb();

//   database.execSync(`
//     PRAGMA journal_mode = WAL;

//     CREATE TABLE IF NOT EXISTS location_log (
//       id TEXT PRIMARY KEY NOT NULL,
//       user_id TEXT NOT NULL,
//       lat REAL NOT NULL,
//       lng REAL NOT NULL,
//       recorded_at TEXT NOT NULL,
//       sync_status TEXT NOT NULL DEFAULT 'pending',
//       remote_error TEXT
//     );

//     CREATE INDEX IF NOT EXISTS idx_location_log_sync_status
//     ON location_log (sync_status);

//     CREATE INDEX IF NOT EXISTS idx_location_log_recorded_at
//     ON location_log (recorded_at);
//   `);

//   const count = database.getFirstSync<{ count: number }>(
//     `SELECT COUNT(*) AS count FROM location_log`
//   );

//   console.log("🗄️ Local SQLite initialized:", DB_NAME);
//   console.log("📦 Existing SQLite row count:", count?.count ?? 0);
// }

// export type LogSyncStatus = "pending" | "synced" | "failed";

// export interface LocationLogEntry {
//   id: string;
//   user_id: string;
//   lat: number;
//   lng: number;
//   recorded_at: string;
//   sync_status: LogSyncStatus;
//   remote_error: string | null;
// }

// /**
//  * Har location capture ke baad call karo.
//  *
//  * wasRemoteSuccess:
//  * true  = Supabase write successful
//  * false = Supabase write failed
//  */
// export function logLocationLocally(
//   userId: string,
//   lat: number,
//   lng: number,
//   wasRemoteSuccess: boolean,
//   errorMessage?: string
// ): void {
//   const database = getDb();

//   const id = Crypto.randomUUID();
//   const recordedAt = new Date().toISOString();
//   const status: LogSyncStatus = wasRemoteSuccess ? "synced" : "pending";

//   try {
//     console.log("📝 Local SQLite insert starting:", {
//       id,
//       userId,
//       lat,
//       lng,
//       recordedAt,
//       status,
//     });

//     database.runSync(
//       `INSERT INTO location_log (
//         id,
//         user_id,
//         lat,
//         lng,
//         recorded_at,
//         sync_status,
//         remote_error
//       )
//       VALUES (?, ?, ?, ?, ?, ?, ?)`,
//       [
//         id,
//         userId,
//         lat,
//         lng,
//         recordedAt,
//         status,
//         errorMessage ?? null,
//       ]
//     );

//     const countBeforePrune = database.getFirstSync<{ count: number }>(
//       `SELECT COUNT(*) AS count FROM location_log`
//     );

//     console.log(
//       "✅ Local SQLite insert completed. Row count before prune:",
//       countBeforePrune?.count ?? 0
//     );

//     pruneOldEntries();

//     const countAfterPrune = database.getFirstSync<{ count: number }>(
//       `SELECT COUNT(*) AS count FROM location_log`
//     );

//     console.log(
//       "📦 SQLite row count after prune:",
//       countAfterPrune?.count ?? 0
//     );

//     const latestEntry = database.getFirstSync<LocationLogEntry>(
//       `SELECT *
//        FROM location_log
//        ORDER BY recorded_at DESC
//        LIMIT 1`
//     );

//     console.log("🧾 Latest local SQLite entry:", latestEntry);
//   } catch (error) {
//     console.log(
//       "❌ Local SQLite insert failed:",
//       error instanceof Error ? error.message : String(error)
//     );

//     throw error;
//   }
// }

// /**
//  * Sirf synced entries ko prune karo.
//  * Latest 1000 synced entries safe rahengi.
//  * Pending entries delete nahi hongi.
//  */
// function pruneOldEntries(): void {
//   const database = getDb();

//   database.runSync(
//     `DELETE FROM location_log
//      WHERE sync_status = 'synced'
//        AND id NOT IN (
//          SELECT id
//          FROM location_log
//          WHERE sync_status = 'synced'
//          ORDER BY recorded_at DESC
//          LIMIT ?
//        )`,
//     [MAX_ENTRIES]
//   );
// }

// /**
//  * Jo entries remote par save nahi hui hain.
//  */
// export function getPendingLocalEntries(): LocationLogEntry[] {
//   const database = getDb();

//   return database.getAllSync<LocationLogEntry>(
//     `SELECT *
//      FROM location_log
//      WHERE sync_status = 'pending'
//      ORDER BY recorded_at ASC`
//   );
// }

// /**
//  * Retry successful hone par entry ko synced mark karo.
//  */
// export function markLocalEntrySynced(id: string): void {
//   const database = getDb();

//   database.runSync(
//     `UPDATE location_log
//      SET sync_status = 'synced',
//          remote_error = NULL
//      WHERE id = ?`,
//     [id]
//   );

//   console.log("✅ Local SQLite entry marked synced:", id);
// }

// /**
//  * Debug/UI ke liye sabhi entries.
//  */
// export function getAllLocalEntries(): LocationLogEntry[] {
//   const database = getDb();

//   return database.getAllSync<LocationLogEntry>(
//     `SELECT *
//      FROM location_log
//      ORDER BY recorded_at DESC`
//   );
// }

// /**
//  * Debug ke liye total row count.
//  */
// export function getLocalLocationCount(): number {
//   const database = getDb();

//   const result = database.getFirstSync<{ count: number }>(
//     `SELECT COUNT(*) AS count FROM location_log`
//   );

//   return result?.count ?? 0;
// }


import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";

const DB_NAME = "app.db";
const MAX_SYNCED_ENTRIES = 1000;
const PRUNE_AFTER_INSERTS = 50;

let db: SQLite.SQLiteDatabase | null = null;
let insertsSinceLastPrune = 0;

function getDb(): SQLite.SQLiteDatabase {
  if (!db) {
    db = SQLite.openDatabaseSync(DB_NAME);
  }

  return db;
}

export type LogSyncStatus = "pending" | "synced" | "failed";

export interface LocationLogEntry {
  id: string;
  user_id: string;
  lat: number;
  lng: number;
  recorded_at: string;
  sync_status: LogSyncStatus;
  remote_error: string | null;
}

/**
 * App startup par ek baar call karo.
 */
export function initLocalLocationLog(): void {
  const database = getDb();

  database.execSync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS location_log (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      recorded_at TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      remote_error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_location_log_sync_status
    ON location_log (sync_status);

    CREATE INDEX IF NOT EXISTS idx_location_log_recorded_at
    ON location_log (recorded_at);

    CREATE INDEX IF NOT EXISTS idx_location_log_user_status_time
    ON location_log (user_id, sync_status, recorded_at);
  `);

  pruneOldEntries();

  const count = database.getFirstSync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM location_log`
  );

  console.log("🗄️ Local SQLite initialized:", DB_NAME);
  console.log("📦 Existing SQLite row count:", count?.count ?? 0);
}

/**
 * Main local-first function.
 *
 * Network request se pehle call hoga.
 * Har new location initially pending save hogi.
 */
export function saveLocationLocally(
  userId: string,
  lat: number,
  lng: number,
  recordedAt: string
): LocationLogEntry {
  if (!userId) {
    throw new Error("Cannot save location without userId");
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("Invalid latitude or longitude");
  }

  const parsedRecordedAt = new Date(recordedAt);

  if (Number.isNaN(parsedRecordedAt.getTime())) {
    throw new Error(`Invalid location timestamp: ${recordedAt}`);
  }

  const entry: LocationLogEntry = {
    id: Crypto.randomUUID(),
    user_id: userId,
    lat,
    lng,
    recorded_at: parsedRecordedAt.toISOString(),
    sync_status: "pending",
    remote_error: null,
  };

  insertEntry(entry);

  return entry;
}

/**
 * Internal SQLite insert.
 */
function insertEntry(entry: LocationLogEntry): void {
  const database = getDb();

  try {
    database.runSync(
      `INSERT INTO location_log (
        id,
        user_id,
        lat,
        lng,
        recorded_at,
        sync_status,
        remote_error
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.user_id,
        entry.lat,
        entry.lng,
        entry.recorded_at,
        entry.sync_status,
        entry.remote_error,
      ]
    );

    insertsSinceLastPrune += 1;

    console.log("✅ Location saved locally:", {
      id: entry.id,
      recordedAt: entry.recorded_at,
      status: entry.sync_status,
    });

    if (insertsSinceLastPrune >= PRUNE_AFTER_INSERTS) {
      pruneOldEntries();
      insertsSinceLastPrune = 0;
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.log("❌ Local SQLite insert failed:", message);

    throw error;
  }
}

/**
 * Latest pending location return karta hai.
 *
 * Guardian sync ke critical path mein newest location use hogi,
 * oldest pending queue automatically drain nahi hogi.
 */
export function getLatestPendingLocalEntry(
  userId: string
): LocationLogEntry | null {
  const database = getDb();

  return (
    database.getFirstSync<LocationLogEntry>(
      `SELECT *
       FROM location_log
       WHERE user_id = ?
         AND sync_status = 'pending'
       ORDER BY recorded_at DESC
       LIMIT 1`,
      [userId]
    ) ?? null
  );
}

/**
 * Existing pending entries debugging/history ke liye.
 *
 * Critical background sync mein getLatestPendingLocalEntry use karna hai.
 */
export function getPendingLocalEntries(
  userId?: string
): LocationLogEntry[] {
  const database = getDb();

  if (userId) {
    return database.getAllSync<LocationLogEntry>(
      `SELECT *
       FROM location_log
       WHERE user_id = ?
         AND sync_status = 'pending'
       ORDER BY recorded_at DESC`,
      [userId]
    );
  }

  return database.getAllSync<LocationLogEntry>(
    `SELECT *
     FROM location_log
     WHERE sync_status = 'pending'
     ORDER BY recorded_at DESC`
  );
}

/**
 * Supabase sync successful hone par exact local row synced mark karo.
 */
export function markLocalEntrySynced(id: string): void {
  const database = getDb();

  database.runSync(
    `UPDATE location_log
     SET sync_status = 'synced',
         remote_error = NULL
     WHERE id = ?`,
    [id]
  );

  console.log("✅ Local entry marked synced:", id);
}

/**
 * Remote sync failure par row pending hi rahegi.
 * Error debugging ke liye save hoga.
 */
export function markLocalEntrySyncFailed(
  id: string,
  errorMessage: string
): void {
  const database = getDb();

  database.runSync(
    `UPDATE location_log
     SET sync_status = 'pending',
         remote_error = ?
     WHERE id = ?`,
    [errorMessage, id]
  );

  console.log("⚠️ Local entry sync failed:", {
    id,
    error: errorMessage,
  });
}

/**
 * Latest locally captured location.
 */
export function getLatestLocalEntry(
  userId?: string
): LocationLogEntry | null {
  const database = getDb();

  if (userId) {
    return (
      database.getFirstSync<LocationLogEntry>(
        `SELECT *
         FROM location_log
         WHERE user_id = ?
         ORDER BY recorded_at DESC
         LIMIT 1`,
        [userId]
      ) ?? null
    );
  }

  return (
    database.getFirstSync<LocationLogEntry>(
      `SELECT *
       FROM location_log
       ORDER BY recorded_at DESC
       LIMIT 1`
    ) ?? null
  );
}

/**
 * Debug/UI ke liye all entries.
 */
export function getAllLocalEntries(
  userId?: string
): LocationLogEntry[] {
  const database = getDb();

  if (userId) {
    return database.getAllSync<LocationLogEntry>(
      `SELECT *
       FROM location_log
       WHERE user_id = ?
       ORDER BY recorded_at DESC`,
      [userId]
    );
  }

  return database.getAllSync<LocationLogEntry>(
    `SELECT *
     FROM location_log
     ORDER BY recorded_at DESC`
  );
}

/**
 * Total local row count.
 */
export function getLocalLocationCount(userId?: string): number {
  const database = getDb();

  if (userId) {
    const result = database.getFirstSync<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM location_log
       WHERE user_id = ?`,
      [userId]
    );

    return result?.count ?? 0;
  }

  const result = database.getFirstSync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM location_log`
  );

  return result?.count ?? 0;
}

/**
 * Sirf older synced entries prune hongi.
 * Pending entries kabhi automatically delete nahi hongi.
 */
function pruneOldEntries(): void {
  const database = getDb();

  database.runSync(
    `DELETE FROM location_log
     WHERE sync_status = 'synced'
       AND id NOT IN (
         SELECT id
         FROM location_log
         WHERE sync_status = 'synced'
         ORDER BY recorded_at DESC
         LIMIT ?
       )`,
    [MAX_SYNCED_ENTRIES]
  );
}

/**
 * Temporary backward-compatible function.
 *
 * Current backgroundLocation.ts abhi ise import karta hai,
 * isliye compile break avoid karne ke liye rakha hai.
 *
 * backgroundLocation.ts update ke baad ise remove kar denge.
 */
export function logLocationLocally(
  userId: string,
  lat: number,
  lng: number,
  wasRemoteSuccess: boolean,
  errorMessage?: string
): void {
  const entry: LocationLogEntry = {
    id: Crypto.randomUUID(),
    user_id: userId,
    lat,
    lng,
    recorded_at: new Date().toISOString(),
    sync_status: wasRemoteSuccess ? "synced" : "pending",
    remote_error: errorMessage ?? null,
  };

  insertEntry(entry);
}