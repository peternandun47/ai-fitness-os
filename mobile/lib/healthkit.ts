import { Platform } from 'react-native';
import { api } from './api';

/**
 * HealthKit integration (MVP v2).
 * Native module would use @kingstinct/react-native-healthkit on iOS.
 * This service posts normalized payloads to the backend after native sync.
 */
export async function syncHealthKitData(): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS !== 'ios') {
    return { ok: false, message: 'HealthKit is iOS only. Use manual check-ins on other platforms.' };
  }

  // Stub: in production, read from HealthKit native module
  const today = new Date().toISOString().split('T')[0];
  const mockPayload = {
    date: today,
    steps: 8500,
    restingHeartRate: 58,
    hrvSdnn: 45,
    sleepMinutes: 390,
    activeCalories: 450,
  };

  try {
    await api.syncHealthKit(mockPayload);
    return { ok: true, message: 'HealthKit data synced (demo payload until native module connected)' };
  } catch (e) {
    return { ok: false, message: String(e) };
  }
}

export async function getHealthKitPermissionInfo() {
  return api.getHealthKitPermissions();
}

export const HEALTHKIT_READ_TYPES = [
  'steps', 'heartRate', 'heartRateVariabilitySDNN', 'restingHeartRate',
  'activeEnergyBurned', 'bodyMass', 'sleepAnalysis', 'workouts',
];
