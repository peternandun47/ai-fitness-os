import type { CardioSession, CardioSnapshot } from '@ai-fitness-os/shared';
import { removeWhitespace, underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { compareIsoDatesDesc, toIsoDateString } from '../utils/dates';

export interface ImportedWorkoutRow {
  type: string;
  durationMin: number;
  elapsedMin?: number;
  calories?: number;
  kilojoules?: number;
  stravaId?: number;
  name?: string;
  startTimeLocal?: string;
  distanceKm?: number;
  avgHr?: number;
  maxHr?: number;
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
  /** WHOOP score.zone_durations (ms per HR zone). */
  zoneDurations?: {
    zone0Ms: number;
    zone1Ms: number;
    zone2Ms: number;
    zone3Ms: number;
    zone4Ms: number;
    zone5Ms: number;
  } | null;
}

interface StravaMetricRow {
  metric_date: string;
  workouts_imported_json: ImportedWorkoutRow[] | null;
}

const RUN_SPORTS = ['run', 'virtualrun', 'trailrun', 'walk', 'hike'];
const RIDE_SPORTS = ['ride', 'virtualride', 'ebikeride', 'gravelride', 'mountainbikeride'];
const SWIM_SPORTS = ['swim'];

export function normalizeSport(sport: string): string {
  return removeWhitespace(sport.toLowerCase());
}

export function isCardioSport(sport: string): boolean {
  const s = normalizeSport(sport);
  return (
    RUN_SPORTS.some((k) => s.includes(k)) ||
    RIDE_SPORTS.some((k) => s.includes(k)) ||
    SWIM_SPORTS.some((k) => s.includes(k)) ||
    ['workout', 'crossfit', 'weighttraining', 'strength', 'row', 'ski', 'iceskate', 'alpineski'].some((k) =>
      s.includes(k)
    )
  );
}

export function isRunSport(sport: string): boolean {
  const s = normalizeSport(sport);
  return RUN_SPORTS.some((k) => s.includes(k));
}

export function isWalkSport(sport: string): boolean {
  const s = normalizeSport(sport);
  return s.includes('walk') || s.includes('hike');
}

/** Running vs walking for Strava run/walk/hike activities. */
export function classifyRunWalk(sport: string): 'run' | 'walk' {
  if (isWalkSport(sport)) return 'walk';
  return 'run';
}

export function isRideSport(sport: string): boolean {
  const s = normalizeSport(sport);
  return RIDE_SPORTS.some((k) => s.includes(k));
}

export function isSwimSport(sport: string): boolean {
  const s = normalizeSport(sport);
  return SWIM_SPORTS.some((k) => s.includes(k));
}

export function isHardCardioSession(session: CardioSession): boolean {
  if (session.relativeEffort != null && session.relativeEffort >= 50) return true;
  if (session.durationMin >= 45 && (session.avgHr ?? 0) >= 155) return true;
  if (isRunSport(session.sport) && session.avgPaceMinPerKm != null && session.avgPaceMinPerKm < 5.5 && session.durationMin >= 25) {
    return true;
  }
  return false;
}

export function toCardioSession(row: ImportedWorkoutRow, date: unknown): CardioSession {
  const isoDate = toIsoDateString(date);
  return {
    stravaId: row.stravaId,
    name: row.name,
    sport: row.type,
    date: isoDate,
    startTimeLocal: row.startTimeLocal ?? null,
    durationMin: row.durationMin,
    elapsedMin: row.elapsedMin ?? null,
    distanceKm: row.distanceKm ?? null,
    calories: row.calories ?? null,
    kilojoules: row.kilojoules ?? null,
    avgHr: row.avgHr ?? null,
    maxHr: row.maxHr ?? null,
    hasHeartrate: row.hasHeartrate ?? null,
    avgPaceMinPerKm: row.avgPaceMinPerKm ?? null,
    avgSpeedKmh: row.avgSpeedKmh ?? null,
    maxSpeedKmh: row.maxSpeedKmh ?? null,
    avgCadence: row.avgCadence ?? null,
    elevationM: row.elevationM ?? null,
    elevHighM: row.elevHighM ?? null,
    elevLowM: row.elevLowM ?? null,
    relativeEffort: row.relativeEffort ?? null,
    avgWatts: row.avgWatts ?? null,
    indoor: row.indoor ?? null,
    commute: row.commute ?? null,
  };
}

function formatPace(paceMinPerKm: number): string {
  const mins = Math.floor(paceMinPerKm);
  const secs = Math.round((paceMinPerKm - mins) * 60);
  return `${mins}:${secs.toString().padStart(2, '0')}/km`;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function hoursSince(isoDate: string, durationMin = 0): number {
  const end = new Date(isoDate + 'T12:00:00');
  end.setMinutes(end.getMinutes() + durationMin);
  return Math.max(0, (Date.now() - end.getTime()) / 3_600_000);
}

export function formatCardioSummary(session: CardioSession): string {
  const parts: string[] = [underscoreToSpace(session.sport)];
  if (session.distanceKm != null && session.distanceKm > 0) {
    parts.push(`${session.distanceKm} km`);
  }
  parts.push(`${session.durationMin} min`);
  if (session.avgHr != null) parts.push(`avg ${Math.round(session.avgHr)} bpm`);
  if (session.avgPaceMinPerKm != null && isRunSport(session.sport)) {
    const mins = Math.floor(session.avgPaceMinPerKm);
    const secs = Math.round((session.avgPaceMinPerKm - mins) * 60);
    parts.push(`${mins}:${secs.toString().padStart(2, '0')}/km`);
  }
  if (session.avgSpeedKmh != null && isRideSport(session.sport)) {
    parts.push(`${session.avgSpeedKmh} km/h`);
  }
  if (session.relativeEffort != null) parts.push(`effort ${Math.round(session.relativeEffort)}`);
  if (session.avgWatts != null) parts.push(`${Math.round(session.avgWatts)}W avg`);
  if (session.elevationM != null && session.elevationM > 0) parts.push(`${session.elevationM}m elev`);
  return parts.join(' · ');
}

/** One-line session description optimized for LLM context. */
export function formatCardioSessionForLlm(session: CardioSession): string {
  const label = session.name?.trim() || underscoreToSpace(session.sport);
  const bits: string[] = [`${session.date}${session.startTimeLocal ? ` ${session.startTimeLocal}` : ''}`, label];

  if (session.distanceKm != null && session.distanceKm > 0) bits.push(`${session.distanceKm} km`);
  bits.push(`${session.durationMin} min moving`);
  if (session.elapsedMin != null && session.elapsedMin !== session.durationMin) {
    bits.push(`${session.elapsedMin} min elapsed`);
  }
  if (session.avgPaceMinPerKm != null && isRunSport(session.sport)) {
    bits.push(`pace ${formatPace(session.avgPaceMinPerKm)}`);
  }
  if (session.avgSpeedKmh != null && isRideSport(session.sport)) bits.push(`${session.avgSpeedKmh} km/h avg`);
  if (session.maxSpeedKmh != null) bits.push(`max ${session.maxSpeedKmh} km/h`);
  if (session.avgHr != null) bits.push(`HR ${Math.round(session.avgHr)} avg`);
  if (session.maxHr != null) bits.push(`${Math.round(session.maxHr)} max`);
  if (session.avgCadence != null) bits.push(`cadence ${Math.round(session.avgCadence)}`);
  if (session.avgWatts != null) bits.push(`${Math.round(session.avgWatts)}W`);
  if (session.kilojoules != null) bits.push(`${Math.round(session.kilojoules)} kJ`);
  if (session.calories != null) bits.push(`${Math.round(session.calories)} kcal`);
  if (session.elevationM != null && session.elevationM > 0) bits.push(`${session.elevationM}m gain`);
  if (session.relativeEffort != null) bits.push(`relative effort ${Math.round(session.relativeEffort)}`);
  if (session.indoor) bits.push('indoor');
  if (session.commute) bits.push('commute');

  return bits.join(' | ');
}

export async function getStravaCardioWeek(userId: string, endDate: string, days = 7): Promise<CardioSession[]> {
  const start = dateDaysAgo(endDate, days - 1);
  return getStravaRunsFromDb(userId, start, endDate, { cardioOnly: true });
}

/** Strava run/walk activities from synced DB rows (no live API). */
export async function getStravaRunsFromDb(
  userId: string,
  startDate: string,
  endDate: string,
  opts?: { cardioOnly?: boolean }
): Promise<CardioSession[]> {
  const rows = await query<StravaMetricRow>(
    `SELECT DISTINCT ON (metric_date) metric_date, workouts_imported_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND source = 'strava' AND metric_date >= $2 AND metric_date <= $3
     ORDER BY metric_date, updated_at DESC`,
    [userId, startDate, endDate]
  );

  const sessions: CardioSession[] = [];
  const seenStravaIds = new Set<number>();
  for (const row of rows) {
    const list = row.workouts_imported_json ?? [];
    for (const w of list) {
      if (opts?.cardioOnly ? !isCardioSport(w.type) : !isRunSport(w.type)) continue;
      if (w.stravaId != null) {
        if (seenStravaIds.has(w.stravaId)) continue;
        seenStravaIds.add(w.stravaId);
      }
      sessions.push(toCardioSession(w, row.metric_date));
    }
  }
  return sessions.sort(
    (a, b) =>
      compareIsoDatesDesc(a.date, b.date) ||
      (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? '')
  );
}

export async function buildCardioSnapshot(userId: string, date: string): Promise<CardioSnapshot> {
  const conn = await queryOne<{ last_sync_at: string | null }>(
    `SELECT last_sync_at FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );

  const empty: CardioSnapshot = {
    connected: Boolean(conn),
    lastSyncAt: conn?.last_sync_at ?? null,
    todaySessions: [],
    yesterdaySessions: [],
    weekSessions: [],
    weeklyMinutes: 0,
    weeklyDistanceKm: { run: 0, ride: 0, swim: 0 },
    weeklyAvgHr: null,
    hardSessionDays7d: 0,
    hoursSinceLastSession: null,
    hoursSinceLastHardCardio: null,
    lastSession: null,
    lastHardSession: null,
  };

  if (!conn) return empty;

  const weekSessions = await getStravaCardioWeek(userId, date, 7);
  const yesterday = dateDaysAgo(date, 1);
  const todaySessions = weekSessions.filter((s) => s.date === date);
  const yesterdaySessions = weekSessions.filter((s) => s.date === yesterday);

  let weeklyMinutes = 0;
  const weeklyDistanceKm = { run: 0, ride: 0, swim: 0 };
  const hrWeighted: Array<{ hr: number; min: number }> = [];
  const hardDays = new Set<string>();

  for (const s of weekSessions) {
    weeklyMinutes += s.durationMin;
    if (s.distanceKm != null) {
      if (isRunSport(s.sport)) weeklyDistanceKm.run += s.distanceKm;
      else if (isRideSport(s.sport)) weeklyDistanceKm.ride += s.distanceKm;
      else if (isSwimSport(s.sport)) weeklyDistanceKm.swim += s.distanceKm;
    }
    if (s.avgHr != null && s.durationMin > 0) {
      hrWeighted.push({ hr: s.avgHr, min: s.durationMin });
    }
    if (isHardCardioSession(s)) hardDays.add(s.date);
  }

  const weeklyAvgHr =
    hrWeighted.length > 0
      ? Math.round(hrWeighted.reduce((sum, w) => sum + w.hr * w.min, 0) / hrWeighted.reduce((sum, w) => sum + w.min, 0))
      : null;

  const lastSession = weekSessions[0] ?? null;
  const hardSessions = weekSessions.filter(isHardCardioSession);
  const lastHardSession = hardSessions[0] ?? null;

  return {
    connected: true,
    lastSyncAt: conn.last_sync_at,
    todaySessions,
    yesterdaySessions,
    weekSessions,
    weeklyMinutes,
    weeklyDistanceKm: {
      run: Math.round(weeklyDistanceKm.run * 10) / 10,
      ride: Math.round(weeklyDistanceKm.ride * 10) / 10,
      swim: Math.round(weeklyDistanceKm.swim * 10) / 10,
    },
    weeklyAvgHr,
    hardSessionDays7d: hardDays.size,
    hoursSinceLastSession: lastSession ? Math.round(hoursSince(lastSession.date, lastSession.durationMin) * 10) / 10 : null,
    hoursSinceLastHardCardio: lastHardSession
      ? Math.round(hoursSince(lastHardSession.date, lastHardSession.durationMin) * 10) / 10
      : null,
    lastSession,
    lastHardSession,
  };
}
