import { parseLocalTimeFragment, underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { toIsoDateString } from '../utils/dates';
import type { WearableImportPayload } from './wearable-import';
import { parseWhoopZoneDurations, type WhoopZoneDurationsMs } from './hr-zones';

export interface WhoopWorkoutDetail {
  type: string;
  durationMin: number;
  strain: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  /** Full ISO start from WHOOP import — used for calendar-day bucketing. */
  startAt: string | null;
  /** HH:mm for display (athlete TZ when derived from startAt). */
  startTimeLocal: string | null;
  distanceKm: number | null;
  zoneDurations: WhoopZoneDurationsMs | null;
  whoopId: string | null;
}

export interface WhoopDayDetail {
  sleepStages: WearableImportPayload['sleepStages'] | null;
  workouts: WhoopWorkoutDetail[];
  activeCalories: number | null;
  bodyMassKg: number | null;
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** WHOOP/Strava sometimes store full ISO timestamps where HH:mm is expected. */
export function normalizeLocalTime(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const s = value.trim();
  if (s.includes('T')) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    const fragment = parseLocalTimeFragment(s);
    if (fragment) return fragment;
  }
  return parseLocalTimeFragment(s);
}

function mapWhoopWorkoutFromJson(w: Record<string, unknown>): WhoopWorkoutDetail {
  const startRaw = typeof w.startTimeLocal === 'string' ? w.startTimeLocal.trim() : '';
  const startAt = startRaw.includes('T') ? startRaw : null;
  return {
    type: String(w.type ?? 'workout'),
    durationMin: numOrNull(w.durationMin) ?? 0,
    strain: numOrNull(w.strain),
    avgHr: numOrNull(w.avgHr),
    maxHr: numOrNull(w.maxHr),
    calories: numOrNull(w.calories),
    startAt,
    startTimeLocal: normalizeLocalTime(startRaw || null),
    distanceKm: numOrNull(w.distanceKm),
    zoneDurations:
      (w.zoneDurations as WhoopZoneDurationsMs | undefined) ??
      parseWhoopZoneDurations(w.zone_durations) ??
      null,
    whoopId: typeof w.whoopId === 'string' ? w.whoopId : null,
  };
}

export function mapWhoopWorkoutsFromJson(
  workouts: Array<Record<string, unknown>> | null | undefined
): WhoopWorkoutDetail[] {
  return (workouts ?? []).map(mapWhoopWorkoutFromJson);
}

export function hasUsableSleepStages(
  stages: WearableImportPayload['sleepStages'] | null | undefined
): stages is NonNullable<WearableImportPayload['sleepStages']> {
  if (!stages) return false;
  return [stages.remMin, stages.deepMin, stages.lightMin, stages.awakeMin, stages.inBedMin].some(
    (m) => m != null && m > 0
  );
}

export interface WhoopTrendDayExtras {
  sleepStages: WearableImportPayload['sleepStages'] | null;
  workouts: WhoopWorkoutDetail[];
}

/** Sleep + workouts keyed by metric date (YYYY-MM-DD) for WHOOP trend days. */
export async function getWhoopTrendExtrasByDates(
  userId: string,
  dates: string[]
): Promise<Map<string, WhoopTrendDayExtras>> {
  const out = new Map<string, WhoopTrendDayExtras>();
  if (dates.length === 0) return out;

  const rows = await query<{
    metric_date: Date | string;
    raw_payload_json: WearableImportPayload & { provider?: string };
    workouts_imported_json: Array<Record<string, unknown>> | null;
  }>(
    `SELECT DISTINCT ON (metric_date) metric_date, raw_payload_json, workouts_imported_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND source = 'whoop' AND metric_date = ANY($2::date[])
     ORDER BY metric_date, updated_at DESC`,
    [userId, dates]
  );

  for (const row of rows) {
    const date = toIsoDateString(row.metric_date);
    const raw = row.raw_payload_json ?? {};
    const sleepStages = raw.sleepStages ?? null;
    const workouts = mapWhoopWorkoutsFromJson(row.workouts_imported_json ?? raw.workouts);
    out.set(date, {
      sleepStages: hasUsableSleepStages(sleepStages) ? sleepStages : null,
      workouts,
    });
  }
  return out;
}

/** @deprecated Use getWhoopTrendExtrasByDates */
export async function getWhoopSleepStagesByDates(
  userId: string,
  dates: string[]
): Promise<Map<string, WearableImportPayload['sleepStages'] | null>> {
  const extras = await getWhoopTrendExtrasByDates(userId, dates);
  const out = new Map<string, WearableImportPayload['sleepStages'] | null>();
  for (const [date, day] of extras) out.set(date, day.sleepStages);
  return out;
}

export async function getWhoopDayDetail(userId: string, date: string): Promise<WhoopDayDetail | null> {
  const row = await queryOne<{
    active_calories: number | null;
    raw_payload_json: WearableImportPayload & { provider?: string };
    workouts_imported_json: Array<Record<string, unknown>> | null;
  }>(
    `SELECT active_calories, raw_payload_json, workouts_imported_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND metric_date = $2 AND source = 'whoop'
     ORDER BY updated_at DESC LIMIT 1`,
    [userId, date]
  );

  if (!row) return null;

  const raw = row.raw_payload_json ?? {};
  const workouts = mapWhoopWorkoutsFromJson(row.workouts_imported_json ?? raw.workouts);

  return {
    sleepStages: hasUsableSleepStages(raw.sleepStages) ? raw.sleepStages! : null,
    workouts,
    activeCalories: numOrNull(row.active_calories),
    bodyMassKg: numOrNull(raw.bodyMassKg),
  };
}

export function formatWhoopWorkoutLine(w: WhoopWorkoutDetail): string {
  const parts = [underscoreToSpace(w.type), `${w.durationMin} min`];
  if (w.strain != null) parts.push(`strain ${w.strain.toFixed(1)}`);
  if (w.avgHr != null) parts.push(`avg ${Math.round(w.avgHr)} bpm`);
  if (w.calories != null) parts.push(`${w.calories} kcal`);
  return parts.join(' · ');
}

export function formatSleepStages(
  stages: NonNullable<WearableImportPayload['sleepStages']>
): string {
  const parts: string[] = [];
  if (stages.deepMin != null) parts.push(`deep ${stages.deepMin}m`);
  if (stages.remMin != null) parts.push(`REM ${stages.remMin}m`);
  if (stages.lightMin != null) parts.push(`light ${stages.lightMin}m`);
  if (stages.awakeMin != null) parts.push(`awake ${stages.awakeMin}m`);
  return parts.length ? parts.join(' · ') : '';
}
