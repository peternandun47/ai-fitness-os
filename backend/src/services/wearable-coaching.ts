import type { RecoveryBand, WearableDailyMetrics, DayType, CardioSnapshot } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { toIsoDateString } from '../utils/dates';
import { computeRecoveryBand, hrvVsBaseline, sevenDayAverage } from './calculations';
import { getWearableMetricsForDate } from './healthkit';
import { buildCardioSnapshot } from './cardio-context';
import { getWhoopDayDetail } from './whoop-detail';
import { enrichWearableStrain } from './whoop-strain';
import {
  countDedupedHardDays,
  dedupeCardioWithWhoop,
  getWhoopWorkoutsByDay,
} from './wearable-dedup';
import type { RecommendationInput } from './recommendation-engine';

export interface WearableCoachingSnapshot {
  today: WearableDailyMetrics | null;
  week: WearableDailyMetrics[];
  whoopConnected: boolean;
  stravaConnected: boolean;
  lastSyncAt: string | null;
  cardio: CardioSnapshot;
  /** Strava snapshot before WHOOP dedupe — use for today's activity display. */
  cardioRaw: CardioSnapshot;
}

export interface WearableTrainingStats {
  weeklyHardSessions: number;
  weeklyStrainAvg: number | null;
  weeklyRecoveryAvg: number | null;
  weeklySleepHoursAvg: number | null;
  todayStrain: number | null;
  legStrainPercentile: number | null;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

export async function getWearableWeek(
  userId: string,
  endDate: string,
  days = 7
): Promise<WearableDailyMetrics[]> {
  const start = dateDaysAgo(endDate, days - 1);
  const rows = await query<WearableDailyMetrics>(
    `SELECT metric_date as "metricDate", source,
            steps, resting_hr as "restingHr", hrv_ms as "hrvMs", sleep_min as "sleepMin",
            sleep_score as "sleepScore", recovery_score as "recoveryScore",
            strain_score as "strainScore", active_calories as "activeCalories",
            hrv_vs_baseline_pct as "hrvVsBaselinePct", recovery_band as "recoveryBand"
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND metric_date >= $2 AND metric_date <= $3 AND source = 'whoop'
     ORDER BY metric_date DESC`,
    [userId, start, endDate]
  );
  return rows.map((row) => ({ ...row, metricDate: toIsoDateString(row.metricDate) }));
}

export async function getWearableCoachingSnapshot(
  userId: string,
  date: string
): Promise<WearableCoachingSnapshot> {
  const [whoopConn, stravaConn, cardioRaw, whoopWorkoutsByDay] = await Promise.all([
    queryOne<{ last_sync_at: string | null }>(
      `SELECT last_sync_at FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`,
      [userId]
    ),
    queryOne<{ last_sync_at: string | null }>(
      `SELECT last_sync_at FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
      [userId]
    ),
    buildCardioSnapshot(userId, date),
    getWhoopWorkoutsByDay(userId, date, 7),
  ]);

  const whoopTodayRaw = await queryOne<WearableDailyMetrics>(
    `SELECT metric_date as "metricDate", source, steps, resting_hr as "restingHr", hrv_ms as "hrvMs",
            sleep_min as "sleepMin", sleep_score as "sleepScore", recovery_score as "recoveryScore",
            strain_score as "strainScore", active_calories as "activeCalories",
            hrv_vs_baseline_pct as "hrvVsBaselinePct", recovery_band as "recoveryBand"
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND metric_date = $2 AND source = 'whoop'
     ORDER BY updated_at DESC LIMIT 1`,
    [userId, date]
  );
  const whoopToday = whoopTodayRaw
    ? { ...whoopTodayRaw, metricDate: toIsoDateString(whoopTodayRaw.metricDate) }
    : null;

  const week = await getWearableWeek(userId, date, 7);
  const whoopDetail = await getWhoopDayDetail(userId, date);
  const todayRaw = whoopToday ?? (week.find((d) => toIsoDateString(d.metricDate) === date) ?? null);
  const today = enrichWearableStrain(todayRaw, whoopDetail?.workouts ?? []);

  const whoopConnected = Boolean(whoopConn);
  const cardio =
    whoopConnected && cardioRaw.connected
      ? dedupeCardioWithWhoop(cardioRaw, week, whoopWorkoutsByDay, date)
      : cardioRaw;

  return {
    today,
    week: week.length ? week : today ? [today] : [],
    whoopConnected,
    stravaConnected: cardioRaw.connected,
    lastSyncAt: whoopConn?.last_sync_at ?? stravaConn?.last_sync_at ?? cardioRaw.lastSyncAt,
    cardio,
    cardioRaw,
  };
}

/** WHOOP recovery % is primary when present; else sleep/HRV heuristic. */
export function resolveRecoveryBand(
  wearable: WearableDailyMetrics | null,
  manual: { sleepHours?: number | null; energy?: number | null; illnessFlag?: boolean }
): RecoveryBand {
  if (manual.illnessFlag) return 'poor';

  if (wearable?.recoveryScore != null) {
    const r = Number(wearable.recoveryScore);
    if (r >= 67) return 'good';
    if (r >= 34) return 'moderate';
    return 'poor';
  }

  const sleepHours =
    manual.sleepHours ??
    (wearable?.sleepMin != null ? Math.round((wearable.sleepMin / 60) * 10) / 10 : null);

  return computeRecoveryBand({
    sleepHours,
    hrvVsBaselinePct: wearable?.hrvVsBaselinePct ?? null,
    manualEnergy: manual.energy ?? null,
    illnessFlag: false,
  });
}

export function buildWearableTrainingStats(week: WearableDailyMetrics[], date: string): WearableTrainingStats {
  const strains = week.map((d) => d.strainScore).filter((s): s is number => s != null);
  const recoveries = week.map((d) => d.recoveryScore).filter((s): s is number => s != null);
  const sleepHours = week
    .map((d) => (d.sleepMin != null ? d.sleepMin / 60 : null))
    .filter((s): s is number => s != null);

  const weeklyHardSessions = week.filter((d) => (d.strainScore ?? 0) >= 14).length;

  const todayRow = week.find((d) => toIsoDateString(d.metricDate) === date);
  const todayStrain = todayRow?.strainScore ?? null;

  let legStrainPercentile: number | null = null;
  if (strains.length >= 3 && todayStrain != null) {
    const sorted = [...strains].sort((a, b) => a - b);
    const rank = sorted.filter((s) => s <= todayStrain).length;
    legStrainPercentile = Math.round((rank / sorted.length) * 100);
  }

  return {
    weeklyHardSessions,
    weeklyStrainAvg: strains.length ? Math.round((strains.reduce((a, b) => a + b, 0) / strains.length) * 10) / 10 : null,
    weeklyRecoveryAvg: recoveries.length
      ? Math.round(recoveries.reduce((a, b) => a + b, 0) / recoveries.length)
      : null,
    weeklySleepHoursAvg: sleepHours.length
      ? Math.round((sleepHours.reduce((a, b) => a + b, 0) / sleepHours.length) * 10) / 10
      : null,
    todayStrain,
    legStrainPercentile,
  };
}

/** Extra kcal allowance from WHOOP day strain (0–200). */
export function strainCalorieAdjustment(strainToday: number | null, recoveryPct: number | null): number {
  if (strainToday == null) return 0;
  let bump = 0;
  if (strainToday >= 18) bump = 200;
  else if (strainToday >= 14) bump = 150;
  else if (strainToday >= 10) bump = 75;
  if (recoveryPct != null && recoveryPct < 34) bump = Math.round(bump * 0.5);
  return bump;
}

export function enrichHrvBaseline(wearable: WearableDailyMetrics | null, week: WearableDailyMetrics[]): WearableDailyMetrics | null {
  if (!wearable) return null;
  if (wearable.hrvVsBaselinePct != null) return wearable;
  if (wearable.hrvMs == null) return wearable;

  const baselineValues = week
    .map((d) => d.hrvMs)
    .filter((v): v is number => v != null && v > 0);
  const baseline = sevenDayAverage(baselineValues);
  if (baseline == null) return wearable;

  return {
    ...wearable,
    hrvVsBaselinePct: hrvVsBaseline(wearable.hrvMs, baseline),
  };
}

export interface TodayStateSlice {
  dailyLog: {
    day_type: string;
    sleep_hours_manual: number | null;
    energy_1_10: number | null;
    illness_flag: boolean;
  } | null;
  meals: Array<{ calories_best: number; protein_best: number; fat_best?: number; carbs_best?: number }>;
  soreness: Record<string, number>;
  injuries: Array<{
    body_area: string;
    status: string;
    restricted_movements: string[];
    restricted_activities: string[];
    pain_threshold_block: number;
  }>;
  weights: Array<{ date: Date; kg: number }>;
  yesterdayWorkout: { workout_type: string } | null;
}

export async function buildRecommendationInputFromState(
  userId: string,
  date: string,
  state: TodayStateSlice,
  profile: { base_calories_kcal: number; base_protein_g: number; leg_day_calorie_bump: number },
  options?: { activity?: string; wearableSnapshot?: WearableCoachingSnapshot }
): Promise<RecommendationInput> {
  const snapshot = options?.wearableSnapshot ?? (await getWearableCoachingSnapshot(userId, date));
  const wearable = enrichHrvBaseline(snapshot.today, snapshot.week);
  const trainingStats = buildWearableTrainingStats(snapshot.week, date);
  const weeklyHardSessions = countDedupedHardDays(snapshot.week, snapshot.cardio);

  const recoveryBand = resolveRecoveryBand(wearable, {
    sleepHours: state.dailyLog?.sleep_hours_manual ?? null,
    energy: state.dailyLog?.energy_1_10 ?? null,
    illnessFlag: state.dailyLog?.illness_flag ?? false,
  });

  const sleepHours =
    state.dailyLog?.sleep_hours_manual ??
    (wearable?.sleepMin != null ? Math.round((wearable.sleepMin / 60) * 10) / 10 : null);

  const weeklyCalorieRows = await query<{ calories: number }>(
    `SELECT COALESCE(SUM(m.calories_best), 0) as calories
     FROM daily_logs dl
     LEFT JOIN meals m ON m.daily_log_id = dl.id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3
     GROUP BY dl.log_date`,
    [userId, dateDaysAgo(date, 6), date]
  );

  return {
    userId,
    date: new Date(date + 'T12:00:00'),
    dayType: (state.dailyLog?.day_type ?? 'upper') as DayType,
    baseCalories: profile.base_calories_kcal,
    baseProtein: profile.base_protein_g,
    legDayBump: profile.leg_day_calorie_bump,
    meals: state.meals,
    soreness: state.soreness,
    injuries: state.injuries.map((i) => ({
      bodyArea: i.body_area,
      status: i.status,
      restrictedMovements: i.restricted_movements || [],
      restrictedActivities: i.restricted_activities || [],
      painThresholdBlock: i.pain_threshold_block,
    })),
    recoveryBand,
    sleepHours,
    hrvVsBaselinePct: wearable?.hrvVsBaselinePct ?? null,
    manualEnergy: state.dailyLog?.energy_1_10 ?? null,
    illnessFlag: state.dailyLog?.illness_flag ?? false,
    weightHistory: state.weights,
    weeklyCalorieAvgs: weeklyCalorieRows.map((r) => Number(r.calories)),
    calorieTargetBase: profile.base_calories_kcal,
    weeklyLegVolumePercentile: trainingStats.legStrainPercentile,
    weeklyHardSessions,
    legDomsHigh: (state.soreness.quads ?? 0) >= 6 || (state.soreness.hamstrings ?? 0) >= 6,
    yesterdayWorkoutType: state.yesterdayWorkout?.workout_type ?? null,
    activity: options?.activity,
    whoopRecoveryPct: wearable?.recoveryScore ?? null,
    whoopStrainToday: wearable?.strainScore ?? trainingStats.todayStrain,
    whoopStrain7dAvg: trainingStats.weeklyStrainAvg,
    whoopSleepScore: wearable?.sleepScore ?? null,
    restingHr: wearable?.restingHr ?? null,
    hrvMs: wearable?.hrvMs ?? null,
    whoopConnected: snapshot.whoopConnected,
    stravaConnected: snapshot.stravaConnected,
    whoopActiveCalories: wearable?.activeCalories ?? null,
    cardio: snapshot.cardio,
    whoopWeek: snapshot.week,
  };
}
