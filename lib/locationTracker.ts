import * as Location from 'expo-location';
import { insertUserLocation } from './userLocationsRepository';
import { checkBreach } from './breachDetection';

const NORMAL_INTERVAL_MS = 10 * 60 * 1000; // 10 min
const BREACH_INTERVAL_MS = 90 * 1000;      // 1.5 min

export interface TrackResult {
  isBreached: boolean;
  nextIntervalMs: number;
}

export async function trackOnce(userId: string): Promise<TrackResult | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const pos = await Location.getCurrentPositionAsync({});
  const { latitude, longitude, accuracy } = pos.coords;

  const breach = checkBreach(userId, latitude, longitude);

  insertUserLocation({
    user_id: userId,
    lat: latitude,
    lng: longitude,
    accuracy_meters: accuracy ? Math.round(accuracy) : null,
    outside_zone: breach.isBreached, // reuse existing schema column
    is_live: true,
  });

  return {
    isBreached: breach.isBreached,
    nextIntervalMs: breach.isBreached ? BREACH_INTERVAL_MS : NORMAL_INTERVAL_MS,
  };
}