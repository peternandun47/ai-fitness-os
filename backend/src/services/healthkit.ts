import type { WearableDailyMetrics, RecoveryBand } from '@ai-fitness-os/shared';
import { computeRecoveryBand, hrvVsBaseline, sevenDayAverage } from './calculations';
import { query, queryOne } from '../db/client';
import { toIsoDateString } from '../utils/dates';
import { APP_NAME } from '../config/brand';

export interface HealthKitPayload {
  date: string;
  steps?: number;
  restingHeartRate?: number;
  hrvSdnn?: number;
  sleepMinutes?: number;
  activeCalories?: number;
  bodyMassKg?: number;
  workouts?: Array<{ type: string; durationMin: number; calories?: number }>;
}

export interface NormalizedWearableMetrics extends WearableDailyMetrics {
  rawPayload?: Record<string, unknown>;
  workoutsImported?: Array<{ type: string; durationMin: number; calories?: number }>;
}

export async function getHrvBaseline(userId: string, days = 14): Promise<number | null> {
  const rows = await query<{ hrv_ms: number }>(
    `SELECT hrv_ms FROM wearable_daily_metrics
     WHERE user_id = $1 AND hrv_ms IS NOT NULL
     ORDER BY metric_date DESC LIMIT $2`,
    [userId, days]
  );
  const values = rows.map((r) => Number(r.hrv_ms));
  return sevenDayAverage(values);
}

export function normalizeHealthKitPayload(payload: HealthKitPayload): NormalizedWearableMetrics {
  return {
    metricDate: payload.date,
    source: 'healthkit',
    steps: payload.steps,
    restingHr: payload.restingHeartRate,
    hrvMs: payload.hrvSdnn,
    sleepMin: payload.sleepMinutes,
    activeCalories: payload.activeCalories,
    workoutsImported: payload.workouts,
    rawPayload: payload as unknown as Record<string, unknown>,
  };
}

export async function computeWearableRecoveryBand(
  userId: string,
  metrics: NormalizedWearableMetrics
): Promise<RecoveryBand> {
  if (metrics.recoveryScore != null) {
    const r = Number(metrics.recoveryScore);
    if (r >= 67) return 'good';
    if (r >= 34) return 'moderate';
    return 'poor';
  }

  let hrvVsBaselinePct: number | null = null;

  if (metrics.hrvMs != null) {
    const baseline = await getHrvBaseline(userId);
    if (baseline != null) {
      hrvVsBaselinePct = hrvVsBaseline(metrics.hrvMs, baseline);
    }
  }

  const sleepHours = metrics.sleepMin != null ? metrics.sleepMin / 60 : null;

  return computeRecoveryBand({
    sleepHours,
    hrvVsBaselinePct,
    manualEnergy: null,
    illnessFlag: false,
  });
}

export async function upsertWearableMetrics(
  userId: string,
  metrics: NormalizedWearableMetrics
): Promise<void> {
  const recoveryBand = await computeWearableRecoveryBand(userId, metrics);

  let hrvVsBaselinePct: number | null = null;
  if (metrics.hrvMs != null) {
    const baseline = await getHrvBaseline(userId);
    if (baseline != null) hrvVsBaselinePct = hrvVsBaseline(metrics.hrvMs, baseline);
  }

  const source = metrics.source ?? 'healthkit';

  await query(
    `INSERT INTO wearable_daily_metrics
      (user_id, metric_date, source, steps, resting_hr, hrv_ms, sleep_min,
       sleep_score, recovery_score, strain_score,
       active_calories, hrv_vs_baseline_pct, recovery_band, workouts_imported_json, raw_payload_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (user_id, metric_date, source) DO UPDATE SET
       steps = EXCLUDED.steps,
       resting_hr = EXCLUDED.resting_hr,
       hrv_ms = EXCLUDED.hrv_ms,
       sleep_min = EXCLUDED.sleep_min,
       sleep_score = EXCLUDED.sleep_score,
       recovery_score = COALESCE(EXCLUDED.recovery_score, wearable_daily_metrics.recovery_score),
       strain_score = COALESCE(EXCLUDED.strain_score, wearable_daily_metrics.strain_score),
       active_calories = COALESCE(EXCLUDED.active_calories, wearable_daily_metrics.active_calories),
       hrv_vs_baseline_pct = EXCLUDED.hrv_vs_baseline_pct,
       recovery_band = EXCLUDED.recovery_band,
       workouts_imported_json = EXCLUDED.workouts_imported_json,
       raw_payload_json = EXCLUDED.raw_payload_json,
       updated_at = NOW()`,
    [
      userId,
      metrics.metricDate,
      source,
      metrics.steps ?? null,
      metrics.restingHr ?? null,
      metrics.hrvMs ?? null,
      metrics.sleepMin ?? null,
      metrics.sleepScore ?? null,
      metrics.recoveryScore ?? null,
      metrics.strainScore ?? null,
      metrics.activeCalories ?? null,
      hrvVsBaselinePct,
      recoveryBand,
      JSON.stringify(metrics.workoutsImported ?? []),
      JSON.stringify(metrics.rawPayload ?? {}),
    ]
  );

  if (metrics.rawPayload && typeof metrics.rawPayload === 'object' && 'bodyMassKg' in metrics.rawPayload) {
    const bodyMass = (metrics.rawPayload as { bodyMassKg?: number }).bodyMassKg;
    const provider = (metrics.rawPayload as { provider?: string }).provider;
    // WHOOP/Strava profile weight is not a daily log — never overwrite manual bodyweight history.
    if (bodyMass != null && provider !== 'whoop' && provider !== 'strava') {
      const existing = await queryOne<{ id: string }>(
        `SELECT id FROM bodyweight_logs
         WHERE user_id = $1 AND logged_at::date = $2::date AND source = $3
         ORDER BY logged_at DESC LIMIT 1`,
        [userId, metrics.metricDate, source]
      );
      if (existing) {
        await query(
          `UPDATE bodyweight_logs SET weight_kg = $1, logged_at = $2 WHERE id = $3`,
          [bodyMass, metrics.metricDate, existing.id]
        );
      } else {
        await query(
          `INSERT INTO bodyweight_logs (user_id, logged_at, weight_kg, source)
           VALUES ($1, $2, $3, $4)`,
          [userId, metrics.metricDate, bodyMass, source]
        );
      }
    }
  }
}

export async function getWearableMetricsForDate(
  userId: string,
  date: string
): Promise<WearableDailyMetrics | null> {
  const row = await queryOne<WearableDailyMetrics>(
    `SELECT metric_date as "metricDate", source, steps, resting_hr as "restingHr",
            hrv_ms as "hrvMs", sleep_min as "sleepMin", sleep_score as "sleepScore",
            recovery_score as "recoveryScore", strain_score as "strainScore",
            active_calories as "activeCalories", hrv_vs_baseline_pct as "hrvVsBaselinePct",
            recovery_band as "recoveryBand"
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND metric_date = $2
     ORDER BY updated_at DESC LIMIT 1`,
    [userId, date]
  );
  return row ? { ...row, metricDate: toIsoDateString(row.metricDate) } : null;
}

export const HEALTHKIT_READ_TYPES = [
  'HKQuantityTypeIdentifier.stepCount',
  'HKQuantityTypeIdentifier.heartRate',
  'HKQuantityTypeIdentifier.heartRateVariabilitySDNN',
  'HKQuantityTypeIdentifier.restingHeartRate',
  'HKQuantityTypeIdentifier.activeEnergyBurned',
  'HKQuantityTypeIdentifier.bodyMass',
  'HKCategoryTypeIdentifier.sleepAnalysis',
  'HKWorkoutType',
];

export const HEALTHKIT_PERMISSIONS = {
  read: HEALTHKIT_READ_TYPES,
  write: ['HKQuantityTypeIdentifier.bodyMass'],
  usageDescriptions: {
    NSHealthShareUsageDescription:
      `${APP_NAME} reads sleep, heart rate, HRV, steps, and workouts to personalize recovery and training recommendations.`,
    NSHealthUpdateUsageDescription:
      `${APP_NAME} may write body weight to Apple Health when you log it in the app.`,
  },
};
