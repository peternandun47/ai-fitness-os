import type { WearableDailyMetrics } from '@ai-fitness-os/shared';
import { mifflinStJeorTdee, proteinTarget } from './calculations';
import { upsertWearableMetrics, type NormalizedWearableMetrics } from './healthkit';
import { query } from '../db/client';

export type WearableProviderId = 'whoop' | 'healthkit' | 'garmin' | 'oura' | 'fitbit' | 'strava';

export interface WearableProvider {
  id: WearableProviderId;
  name: string;
  description: string;
  available: boolean;
  note?: string;
}

import type { WhoopZoneDurationsMs } from './hr-zones';

export interface WearableImportPayload {
  date: string;
  steps?: number;
  restingHeartRate?: number;
  /** WHOOP reports RMSSD; legacy field name kept for HealthKit SDNN imports. */
  hrvSdnn?: number;
  hrvRmssd?: number;
  sleepMinutes?: number;
  sleepScore?: number;
  sleepStages?: {
    remMin: number | null;
    deepMin: number | null;
    lightMin: number | null;
    awakeMin: number | null;
    inBedMin: number | null;
  };
  activeCalories?: number;
  bodyMassKg?: number;
  recoveryScore?: number;
  strainScore?: number;
  workouts?: Array<{
    whoopId?: string;
    scoreState?: string;
    type: string;
    durationMin: number;
    elapsedMin?: number;
    calories?: number;
    kilojoules?: number;
    strain?: number;
    avgHr?: number;
    maxHr?: number;
    startTimeLocal?: string;
    stravaId?: number;
    name?: string;
    distanceKm?: number;
    hasHeartrate?: boolean;
    avgPaceMinPerKm?: number;
    avgSpeedKmh?: number;
    maxSpeedKmh?: number;
    avgCadence?: number;
    elevationM?: number;
    elevHighM?: number;
    elevLowM?: number;
    relativeEffort?: number;
    avgWatts?: number;
    indoor?: boolean;
    commute?: boolean;
    zoneDurations?: WhoopZoneDurationsMs | null;
  }>;
}

export interface ProfileDraft {
  name: string | null;
  sex: 'male' | 'female' | 'other';
  birthDate: string;
  heightCm: number | null;
  weightKg: number | null;
  phaseType: string;
  targetWeightKg: number | null;
  baseCalories: number | null;
  baseProtein: number | null;
  sports: string[];
  inferred: {
    weightKg: boolean;
    baseCalories: boolean;
    baseProtein: boolean;
    activityLevel: string;
  };
  wearableSummary: {
    source: WearableProviderId;
    avgSleepHours: number | null;
    avgHrvMs: number | null;
    avgRestingHr: number | null;
    avgSteps: number | null;
    avgRecoveryScore: number | null;
    syncDays: number;
  };
}

const PROVIDERS: WearableProvider[] = [
  {
    id: 'strava',
    name: 'Strava',
    description: 'Runs, rides, swims, strength. Activity and training load.',
    available: false,
    note: 'Secure OAuth. Activities synced server-side.',
  },
  {
    id: 'whoop',
    name: 'WHOOP',
    description: 'Recovery, strain, sleep, HRV, resting HR',
    available: false, // resolved at runtime in listWearableProviders()
    note: 'Secure OAuth. Tokens stored server-side only.',
  },
  {
    id: 'healthkit',
    name: 'Apple Health',
    description: 'Sleep, HRV, steps, workouts, body mass',
    available: true,
    note: 'Native sync on iOS; demo import on web',
  },
  {
    id: 'garmin',
    name: 'Garmin',
    description: 'Training load, sleep, body battery, HR',
    available: true,
    note: 'Connect IQ / Health API. Demo import for now.',
  },
  {
    id: 'oura',
    name: 'Oura',
    description: 'Sleep, readiness, activity',
    available: true,
    note: 'Imported via Apple Health or Oura API',
  },
  {
    id: 'fitbit',
    name: 'Fitbit',
    description: 'Steps, sleep, resting HR',
    available: true,
    note: 'Imported via Apple Health or Fitbit API',
  },
];

const DEMO_PAYLOADS: Record<WearableProviderId, WearableImportPayload> = {
  strava: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 77.5,
    activeCalories: 620,
    steps: 9200,
    workouts: [
      {
        type: 'run',
        durationMin: 42,
        calories: 380,
        name: 'Morning Run',
        distanceKm: 8.2,
        avgHr: 158,
        avgPaceMinPerKm: 5.1,
        relativeEffort: 62,
      },
      {
        type: 'weighttraining',
        durationMin: 55,
        calories: 240,
        avgHr: 124,
      },
    ],
  },
  whoop: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 78.2,
    restingHeartRate: 52,
    hrvSdnn: 68,
    sleepMinutes: 418,
    recoveryScore: 74,
    strainScore: 11.2,
    activeCalories: 540,
    steps: 8800,
    workouts: [{ type: 'strength', durationMin: 52, calories: 320 }],
  },
  healthkit: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 79.0,
    restingHeartRate: 58,
    hrvSdnn: 45,
    sleepMinutes: 392,
    activeCalories: 460,
    steps: 10200,
    workouts: [{ type: 'pickleball', durationMin: 75, calories: 410 }],
  },
  garmin: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 77.8,
    restingHeartRate: 55,
    hrvSdnn: 52,
    sleepMinutes: 405,
    recoveryScore: 68,
    activeCalories: 510,
    steps: 11400,
    workouts: [{ type: 'running', durationMin: 35, calories: 280 }],
  },
  oura: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 76.5,
    restingHeartRate: 54,
    hrvSdnn: 62,
    sleepMinutes: 430,
    recoveryScore: 81,
    sleepScore: 88,
    steps: 7600,
    activeCalories: 390,
  },
  fitbit: {
    date: new Date().toISOString().split('T')[0],
    bodyMassKg: 80.1,
    restingHeartRate: 61,
    sleepMinutes: 375,
    steps: 9800,
    activeCalories: 420,
  },
};

function dbSource(provider: WearableProviderId): WearableDailyMetrics['source'] {
  if (provider === 'whoop') return 'whoop';
  if (provider === 'garmin') return 'garmin';
  if (provider === 'strava') return 'strava';
  return 'healthkit';
}

function inferSports(workouts?: WearableImportPayload['workouts']): string[] {
  if (!workouts?.length) return [];
  const types = workouts.map((w) => w.type.toLowerCase());
  const sports: string[] = [];
  if (types.some((t) => t.includes('pickleball'))) sports.push('pickleball');
  if (types.some((t) => ['run', 'running', 'jog'].some((k) => t.includes(k)))) sports.push('running');
  if (types.some((t) => ['strength', 'weights', 'gym'].some((k) => t.includes(k)))) sports.push('strength');
  if (types.some((t) => ['cycle', 'bike', 'cycling', 'ride', 'virtualride'].some((k) => t.includes(k)))) sports.push('cycling');
  if (types.some((t) => ['swim', 'swimming'].some((k) => t.includes(k)))) sports.push('swimming');
  if (types.some((t) => ['weight', 'strength', 'gym', 'crossfit', 'workout'].some((k) => t.includes(k)))) {
    if (!sports.includes('strength')) sports.push('strength');
  }
  return sports.length ? sports : ['general_fitness'];
}

function inferActivityLevel(payload: WearableImportPayload): { factor: number; label: string } {
  const steps = payload.steps ?? 0;
  const strain = payload.strainScore ?? 0;
  const active = payload.activeCalories ?? 0;

  if (strain >= 14 || steps >= 12000 || active >= 600) {
    return { factor: 1.725, label: 'Very active (wearable)' };
  }
  if (strain >= 10 || steps >= 8000 || active >= 400) {
    return { factor: 1.55, label: 'Moderately active (wearable)' };
  }
  if (steps >= 5000 || active >= 250) {
    return { factor: 1.375, label: 'Lightly active (wearable)' };
  }
  return { factor: 1.2, label: 'Sedentary (wearable)' };
}

export function normalizeWearablePayload(
  provider: WearableProviderId,
  payload: WearableImportPayload
): NormalizedWearableMetrics {
  return {
    metricDate: payload.date,
    source: dbSource(provider),
    steps: payload.steps,
    restingHr: payload.restingHeartRate,
    hrvMs: payload.hrvRmssd ?? payload.hrvSdnn,
    sleepMin: payload.sleepMinutes,
    sleepScore: payload.sleepScore,
    recoveryScore: payload.recoveryScore,
    strainScore: payload.strainScore,
    activeCalories: payload.activeCalories,
    workoutsImported: payload.workouts,
    rawPayload: { ...payload, provider },
  };
}

export function inferProfileDraft(
  provider: WearableProviderId,
  payload: WearableImportPayload,
  syncDays = 7
): ProfileDraft {
  const weightKg = payload.bodyMassKg ?? null;
  const activity = inferActivityLevel(payload);
  const defaultSex: ProfileDraft['sex'] = 'male';
  const defaultBirthDate = '1990-01-01';
  const defaultHeight = 175;
  const age = new Date().getFullYear() - new Date(defaultBirthDate).getFullYear();

  let baseCalories: number | null = null;
  let baseProtein: number | null = null;
  if (weightKg != null) {
    const tdee = mifflinStJeorTdee(defaultSex, weightKg, defaultHeight, age, activity.factor);
    baseCalories = Math.round(tdee - 300);
    baseProtein = proteinTarget(weightKg, 'recomp');
  }

  const targetWeightKg = weightKg != null ? Math.round((weightKg - 3) * 10) / 10 : null;

  return {
    name: null,
    sex: defaultSex,
    birthDate: defaultBirthDate,
    heightCm: null,
    weightKg,
    phaseType: 'recomp',
    targetWeightKg,
    baseCalories,
    baseProtein,
    sports: inferSports(payload.workouts),
    inferred: {
      weightKg: weightKg != null,
      baseCalories: baseCalories != null,
      baseProtein: baseProtein != null,
      activityLevel: activity.label,
    },
    wearableSummary: {
      source: provider,
      avgSleepHours: payload.sleepMinutes != null ? Math.round((payload.sleepMinutes / 60) * 10) / 10 : null,
      avgHrvMs: payload.hrvSdnn ?? null,
      avgRestingHr: payload.restingHeartRate ?? null,
      avgSteps: payload.steps ?? null,
      avgRecoveryScore: payload.recoveryScore ?? null,
      syncDays,
    },
  };
}

function isStravaConfigured(): boolean {
  return Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET);
}

function isWhoopConfigured(): boolean {
  return Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET);
}

export function listWearableProviders(): WearableProvider[] {
  return PROVIDERS.map((p) => {
    if (p.id === 'whoop') return { ...p, available: isWhoopConfigured() };
    if (p.id === 'strava') return { ...p, available: isStravaConfigured() };
    return p;
  });
}

export async function importWearableForSetup(
  userId: string,
  provider: WearableProviderId,
  payload?: WearableImportPayload
): Promise<{ profileDraft: ProfileDraft; synced: boolean }> {
  if (provider === 'whoop') {
    throw new Error('Use WHOOP OAuth connect flow instead of demo import');
  }
  if (provider === 'strava') {
    throw new Error('Use Strava OAuth connect flow instead of demo import');
  }
  const data = payload ?? DEMO_PAYLOADS[provider];
  const normalized = normalizeWearablePayload(provider, data);

  await upsertWearableMetrics(userId, normalized);

  const syncDays = 7;
  for (let i = 1; i < syncDays; i++) {
    const d = new Date(data.date);
    d.setDate(d.getDate() - i);
    const dayPayload: WearableImportPayload = {
      ...data,
      date: d.toISOString().split('T')[0],
      steps: data.steps != null ? Math.round(data.steps * (0.85 + Math.random() * 0.3)) : undefined,
      hrvSdnn: data.hrvSdnn != null ? Math.round(data.hrvSdnn * (0.9 + Math.random() * 0.2)) : undefined,
      recoveryScore: data.recoveryScore != null ? Math.min(100, Math.round(data.recoveryScore * (0.9 + Math.random() * 0.2))) : undefined,
    };
    await upsertWearableMetrics(userId, normalizeWearablePayload(provider, dayPayload));
  }

  await query(
    `UPDATE user_profile_constraints
     SET sports = $1
     WHERE user_id = $2`,
    [inferSports(data.workouts), userId]
  );

  return {
    profileDraft: inferProfileDraft(provider, data, syncDays),
    synced: true,
  };
}
