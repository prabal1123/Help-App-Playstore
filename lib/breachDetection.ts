import { distanceInMeters } from './geoUtils';
import { getCachedSafeZones } from './safeZonesCache';

export interface BreachResult {
  isBreached: boolean;
  nearestZoneId: string | null;
  distanceFromNearest: number | null;
}

export function checkBreach(userId: string, lat: number, lng: number): BreachResult {
  const zones = getCachedSafeZones(userId);

  // Koi safe zone configure nahi hai -> breach ka concept hi nahi hai abhi
  if (zones.length === 0) {
    return { isBreached: false, nearestZoneId: null, distanceFromNearest: null };
  }

  let nearestZoneId: string | null = null;
  let minDistance = Infinity;
  let insideAnyZone = false;

  for (const zone of zones) {
    const d = distanceInMeters(lat, lng, zone.center_lat, zone.center_lng);
    if (d < minDistance) {
      minDistance = d;
      nearestZoneId = zone.id;
    }
    if (d <= zone.radius_meters) insideAnyZone = true;
  }

  return { isBreached: !insideAnyZone, nearestZoneId, distanceFromNearest: minDistance };
}