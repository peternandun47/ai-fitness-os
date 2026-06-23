import { queryOne } from '../db/client';
import type { WearableImportPayload } from './wearable-import';

export interface WhoopWorkoutDetail {
  type: string;
  durationMin: number;
  strain: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  startTimeLocal: string | null;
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
    const match = s.match(/T(\d{2}):(\d{2})/);
    if (match) return `${Number(match[1])}:${match[2]}`;
  }
  const hm = s.match(/^(\d{1,2}):(\d{2})/);
  if (hm) return `${Number(hm[1])}:${hm[2]}`;
  return null;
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
  const workouts = (row.workouts_imported_json ?? raw.workouts ?? []).map((w) => ({
    type: String(w.type ?? 'workout'),
    durationMin: numOrNull(w.durationMin) ?? 0,
    strain: numOrNull(w.strain),
    avgHr: numOrNull(w.avgHr),
    maxHr: numOrNull(w.maxHr),
    calories: numOrNull(w.calories),
    startTimeLocal: normalizeLocalTime(typeof w.startTimeLocal === 'string' ? w.startTimeLocal : null),
  }));

  return {
    sleepStages: raw.sleepStages ?? null,
    workouts,
    activeCalories: numOrNull(row.active_calories),
    bodyMassKg: numOrNull(raw.bodyMassKg),
  };
}

export function formatWhoopWorkoutLine(w: WhoopWorkoutDetail): string {
  const parts = [w.type.replace(/_/g, ' '), `${w.durationMin} min`];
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
