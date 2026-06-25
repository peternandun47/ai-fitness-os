import type { ImportedWorkoutRow } from './cardio-context';
import type { WhoopWorkoutsByDay } from './wearable-dedup';
import type { WhoopWorkoutDetail } from './whoop-detail';
import { toIsoDateString } from '../utils/dates';
import { query } from '../db/client';

export interface WhoopZoneDurationsMs {
  zone0Ms: number;
  zone1Ms: number;
  zone2Ms: number;
  zone3Ms: number;
  zone4Ms: number;
  zone5Ms: number;
}

export interface HrZonesBucketSummary {
  zone1to3Min: number;
  zone4to5Min: number;
}

export interface HrZonesLoadSummary {
  today: HrZonesBucketSummary | null;
  week: HrZonesBucketSummary | null;
}

const EMPTY_ZONES: WhoopZoneDurationsMs = {
  zone0Ms: 0,
  zone1Ms: 0,
  zone2Ms: 0,
  zone3Ms: 0,
  zone4Ms: 0,
  zone5Ms: 0,
};

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Parse WHOOP API `score.zone_durations` (milliseconds per zone). */
export function parseWhoopZoneDurations(raw: unknown): WhoopZoneDurationsMs | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const zone0Ms = num(o.zone_zero_milli ?? o.zone0Ms);
  const zone1Ms = num(o.zone_one_milli ?? o.zone1Ms);
  const zone2Ms = num(o.zone_two_milli ?? o.zone2Ms);
  const zone3Ms = num(o.zone_three_milli ?? o.zone3Ms);
  const zone4Ms = num(o.zone_four_milli ?? o.zone4Ms);
  const zone5Ms = num(o.zone_five_milli ?? o.zone5Ms);
  const total = zone0Ms + zone1Ms + zone2Ms + zone3Ms + zone4Ms + zone5Ms;
  if (total <= 0) return null;
  return { zone0Ms, zone1Ms, zone2Ms, zone3Ms, zone4Ms, zone5Ms };
}

export function zonesToBuckets(z: WhoopZoneDurationsMs): HrZonesBucketSummary {
  return {
    zone1to3Min: Math.round((z.zone1Ms + z.zone2Ms + z.zone3Ms) / 60_000),
    zone4to5Min: Math.round((z.zone4Ms + z.zone5Ms) / 60_000),
  };
}

function addZones(a: WhoopZoneDurationsMs, b: WhoopZoneDurationsMs): WhoopZoneDurationsMs {
  return {
    zone0Ms: a.zone0Ms + b.zone0Ms,
    zone1Ms: a.zone1Ms + b.zone1Ms,
    zone2Ms: a.zone2Ms + b.zone2Ms,
    zone3Ms: a.zone3Ms + b.zone3Ms,
    zone4Ms: a.zone4Ms + b.zone4Ms,
    zone5Ms: a.zone5Ms + b.zone5Ms,
  };
}

function zonesFromWorkoutRow(workout: ImportedWorkoutRow | Record<string, unknown>): WhoopZoneDurationsMs | null {
  const row = workout as ImportedWorkoutRow & { zoneDurations?: WhoopZoneDurationsMs; zone_durations?: unknown };
  if (row.zoneDurations) {
    const z = row.zoneDurations;
    const total = z.zone0Ms + z.zone1Ms + z.zone2Ms + z.zone3Ms + z.zone4Ms + z.zone5Ms;
    return total > 0 ? z : null;
  }
  return parseWhoopZoneDurations(row.zone_durations);
}

function sumWorkoutsZones(workouts: ImportedWorkoutRow[]): WhoopZoneDurationsMs | null {
  let acc: WhoopZoneDurationsMs | null = null;
  for (const w of workouts) {
    const z = zonesFromWorkoutRow(w);
    if (!z) continue;
    acc = acc ? addZones(acc, z) : { ...z };
  }
  return acc;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function whoopDetailToRow(w: WhoopWorkoutDetail): ImportedWorkoutRow {
  return {
    type: w.type,
    durationMin: w.durationMin,
    avgHr: w.avgHr ?? undefined,
    calories: w.calories ?? undefined,
    startTimeLocal: w.startTimeLocal ?? undefined,
    zoneDurations: w.zoneDurations ?? undefined,
  };
}

export function mergeWhoopDetailForDate(
  whoopByDay: WhoopWorkoutsByDay,
  date: string,
  whoopTodayDetail?: WhoopWorkoutDetail[] | null
): WhoopWorkoutsByDay {
  if (!whoopTodayDetail?.length) return whoopByDay;
  return {
    ...whoopByDay,
    [date]: whoopTodayDetail.map(whoopDetailToRow),
  };
}

function aggregateWhoopByDay(
  whoopByDay: WhoopWorkoutsByDay,
  dates: string[]
): HrZonesBucketSummary | null {
  let acc: WhoopZoneDurationsMs | null = null;
  for (const date of dates) {
    const dayZones = sumWorkoutsZones(whoopByDay[date] ?? []);
    if (!dayZones) continue;
    acc = acc ? addZones(acc, dayZones) : dayZones;
  }
  return acc ? zonesToBuckets(acc) : null;
}

/** Sum WHOOP workout HR zones for today and the trailing 7 days. */
export function getWhoopHrZonesSummary(
  date: string,
  whoopByDay: WhoopWorkoutsByDay,
  whoopConnected: boolean,
  whoopTodayDetail?: WhoopWorkoutDetail[] | null
): HrZonesLoadSummary {
  if (!whoopConnected) {
    return { today: null, week: null };
  }

  const merged = mergeWhoopDetailForDate(whoopByDay, date, whoopTodayDetail);
  const weekDates = Array.from({ length: 7 }, (_, i) => dateDaysAgo(date, 6 - i));

  return {
    today: aggregateWhoopByDay(merged, [date]),
    week: aggregateWhoopByDay(merged, weekDates),
  };
}

/** Reload WHOOP workouts from DB (includes zone data after re-sync). */
export async function loadWhoopHrZonesSummary(
  userId: string,
  date: string,
  whoopConnected: boolean,
  whoopTodayDetail?: WhoopWorkoutDetail[] | null
): Promise<HrZonesLoadSummary> {
  if (!whoopConnected) {
    return { today: null, week: null };
  }

  const start = dateDaysAgo(date, 6);
  const rows = await query<{
    metric_date: string;
    workouts_imported_json: ImportedWorkoutRow[] | null;
    raw_payload_json: { workouts?: Array<Record<string, unknown>> } | null;
  }>(
    `SELECT DISTINCT ON (metric_date) metric_date, workouts_imported_json, raw_payload_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND source = 'whoop' AND metric_date >= $2 AND metric_date <= $3
     ORDER BY metric_date, updated_at DESC`,
    [userId, start, date]
  );

  const whoopByDay: WhoopWorkoutsByDay = {};
  for (const row of rows) {
    const imported = row.workouts_imported_json ?? [];
    const fromRaw = (row.raw_payload_json?.workouts ?? []).map((w) => {
      const z = parseWhoopZoneDurations(
        (w as { zone_durations?: unknown }).zone_durations ??
          (w as { zoneDurations?: unknown }).zoneDurations
      );
      return {
        type: String(w.type ?? 'workout'),
        durationMin: num(w.durationMin) || 1,
        zoneDurations: z ?? undefined,
      } satisfies ImportedWorkoutRow;
    });
    const list = imported.length ? imported : fromRaw;
    if (list.length) whoopByDay[toIsoDateString(row.metric_date)] = list;
  }

  return getWhoopHrZonesSummary(date, whoopByDay, true, whoopTodayDetail);
}

export function emptyZoneDurations(): WhoopZoneDurationsMs {
  return { ...EMPTY_ZONES };
}
