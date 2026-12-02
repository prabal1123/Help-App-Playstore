import { getDb } from './db';

export interface SafeZone {
  id: string;
  user_id: string;
  guardian_id: string;
  name: string | null;
  center_lat: number;
  center_lng: number;
  radius_meters: number;
  active: boolean;
  updated_at: string;
}

type SafeZoneRow = Omit<SafeZone, 'active'> & { active: number };

function rowToSafeZone(row: SafeZoneRow): SafeZone {
  return { ...row, active: !!row.active };
}

export async function refreshSafeZonesCache(supabaseClient: any, userId: string): Promise<void> {
  const { data, error } = await supabaseClient
    .from('help_app_safe_zones')
    .select('id, user_id, guardian_id, name, center_lat, center_lng, radius_meters, active, updated_at')
    .eq('user_id', userId)
    .eq('active', true);

  if (error) {
    console.warn('Safe zones fetch failed, keeping old cache:', error.message);
    return;
  }

  const database = getDb();
  database.runSync(`DELETE FROM safe_zones_cache WHERE user_id = ?`, [userId]);

  for (const zone of data ?? []) {
    database.runSync(
      `INSERT INTO safe_zones_cache
        (id, user_id, guardian_id, name, center_lat, center_lng, radius_meters, active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [zone.id, zone.user_id, zone.guardian_id, zone.name, zone.center_lat,
       zone.center_lng, zone.radius_meters, zone.active ? 1 : 0, zone.updated_at]
    );
  }
}

export function getCachedSafeZones(userId: string): SafeZone[] {
  const database = getDb();
  const rows = database.getAllSync<SafeZoneRow>(
    `SELECT * FROM safe_zones_cache WHERE user_id = ? AND active = 1`,
    [userId]
  );
  return rows.map(rowToSafeZone);
}