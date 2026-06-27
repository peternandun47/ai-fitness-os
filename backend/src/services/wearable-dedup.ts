import type { CardioSession, CardioSnapshot, WearableDailyMetrics } from '@ai-fitness-os/shared';
import { query } from '../db/client';
import type { ImportedWorkoutRow } from './cardio-context';
import {
  isHardCardioSession,
  isRideSport,
  isRunSport,
  isSwimSport,
  isWalkSport,
  normalizeSport,
} from './cardio-context';
import { compareIsoDatesDesc, toIsoDateString } from '../utils/dates';

export interface WhoopWorkoutsByDay {
  [date: string]: ImportedWorkoutRow[];
}

const SPORT_FAMILIES: Record<string, string[]> = {
  run: ['run', 'running', 'virtualrun', 'trailrun', 'jog'],
  ride: ['ride', 'cycling', 'bike', 'virtualride', 'ebikeride', 'gravelride'],
  swim: ['swim', 'swimming'],
  walk: ['walk', 'hike', 'walking'],
  row: ['row', 'rowing'],
  strength: ['weight', 'strength', 'functional', 'crossfit', 'workout', 'weighttraining', 'lift', 'gym', 'bodybuilding'],
  tennis: ['tennis'],
  pickleball: ['pickleball'],
  cricket: ['cricket'],
  sport: ['sport', 'activity', 'soccer', 'football', 'basketball', 'badminton', 'squash', 'padel', 'other'],
};

const WHOOP_CARDIO_FAMILIES = new Set(['run', 'ride', 'swim', 'walk', 'tennis', 'pickleball', 'cricket', 'sport']);

function isWhoopCardioWorkout(type: string): boolean {
  const family = sportFamily(type);
  return family != null && WHOOP_CARDIO_FAMILIES.has(family);
}

export function sportFamily(sport: string): string | null {
  const s = normalizeSport(sport);
  for (const [family, keys] of Object.entries(SPORT_FAMILIES)) {
    if (keys.some((k) => s.includes(k))) return family;
  }
  return null;
}

export function durationTolerance(aMin: number, bMin: number): number {
  return Math.max(12, Math.round(Math.max(aMin, bMin) * 0.25));
}

/** Same effort if same day, similar duration, compatible sport. */
export function sessionOverlapsWhoopWorkout(session: CardioSession, whoopWorkout: ImportedWorkoutRow): boolean {
  const f1 = sportFamily(session.sport);
  const f2 = sportFamily(whoopWorkout.type);
  if (f2 === 'strength') return false;
  if (f1 && f2 && f1 !== f2) return false;

  const durDiff = Math.abs(session.durationMin - whoopWorkout.durationMin);
  return durDiff <= durationTolerance(session.durationMin, whoopWorkout.durationMin);
}

/** Looser match for step dedup — generic WHOOP labels (activity/other) still pair with Strava. */
export function sessionOverlapsWhoopWorkoutLoose(session: CardioSession, whoopWorkout: ImportedWorkoutRow): boolean {
  const f1 = sportFamily(session.sport);
  const f2 = sportFamily(whoopWorkout.type);
  if (f1 && f2 && f1 !== f2) {
    const generic = new Set(['sport']);
    if (!generic.has(f1) && !generic.has(f2)) return false;
  }

  const durDiff = Math.abs(session.durationMin - whoopWorkout.durationMin);
  return durDiff <= durationTolerance(session.durationMin, whoopWorkout.durationMin);
}

function isWhoopWalkWorkout(type: string): boolean {
  return isWalkSport(type) || sportFamily(type) === 'walk';
}

function whoopWorkoutMatchesSession(session: CardioSession, whoopWorkout: ImportedWorkoutRow): boolean {
  return (
    sessionOverlapsWhoopWorkout(session, whoopWorkout) ||
    sessionOverlapsWhoopWorkoutLoose(session, whoopWorkout)
  );
}

function bestWhoopMatch(
  session: CardioSession,
  whoopWorkouts: ImportedWorkoutRow[]
): ImportedWorkoutRow | null {
  const strict = whoopWorkouts.find((w) => sessionOverlapsWhoopWorkout(session, w));
  if (strict) return strict;
  return whoopWorkouts.find((w) => sessionOverlapsWhoopWorkoutLoose(session, w)) ?? null;
}

export function sessionOverlapsWhoopDay(
  session: CardioSession,
  whoopWorkouts: ImportedWorkoutRow[],
  whoopStrain?: number | null
): boolean {
  if (whoopWorkouts.some((w) => whoopWorkoutMatchesSession(session, w))) return true;
  if ((whoopStrain ?? 0) >= 14 && whoopWorkouts.length === 0 && isHardCardioSession(session)) {
    return true;
  }
  return false;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

export async function getWhoopWorkoutsByDay(
  userId: string,
  endDate: string,
  days = 7
): Promise<WhoopWorkoutsByDay> {
  const start = dateDaysAgo(endDate, days - 1);
  const rows = await query<{
    metric_date: string;
    workouts_imported_json: ImportedWorkoutRow[] | null;
    raw_payload_json: { workouts?: ImportedWorkoutRow[] } | null;
  }>(
    `SELECT DISTINCT ON (metric_date) metric_date, workouts_imported_json, raw_payload_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND source = 'whoop' AND metric_date >= $2 AND metric_date <= $3
     ORDER BY metric_date, updated_at DESC`,
    [userId, start, endDate]
  );

  const byDay: WhoopWorkoutsByDay = {};
  for (const row of rows) {
    const list = row.workouts_imported_json ?? row.raw_payload_json?.workouts ?? [];
    if (list.length) byDay[toIsoDateString(row.metric_date)] = list;
  }
  return byDay;
}

function whoopStrainByDate(week: WearableDailyMetrics[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const d of week) {
    if (d.strainScore != null) map.set(toIsoDateString(d.metricDate), Number(d.strainScore));
  }
  return map;
}

function aggregateSessions(sessions: CardioSession[]): Pick<
  CardioSnapshot,
  | 'weeklyMinutes'
  | 'weeklyDistanceKm'
  | 'weeklyAvgHr'
  | 'hardSessionDays7d'
  | 'hoursSinceLastSession'
  | 'hoursSinceLastHardCardio'
  | 'lastSession'
  | 'lastHardSession'
> {
  let weeklyMinutes = 0;
  const weeklyDistanceKm = { run: 0, ride: 0, swim: 0 };
  const hrWeighted: Array<{ hr: number; min: number }> = [];
  const hardDays = new Set<string>();

  for (const s of sessions) {
    weeklyMinutes += s.durationMin;
    if (s.distanceKm != null) {
      if (isRunSport(s.sport)) weeklyDistanceKm.run += s.distanceKm;
      else if (isRideSport(s.sport)) weeklyDistanceKm.ride += s.distanceKm;
      else if (isSwimSport(s.sport)) weeklyDistanceKm.swim += s.distanceKm;
    }
    if (s.avgHr != null && s.durationMin > 0) hrWeighted.push({ hr: s.avgHr, min: s.durationMin });
    if (isHardCardioSession(s)) hardDays.add(s.date);
  }

  const weeklyAvgHr =
    hrWeighted.length > 0
      ? Math.round(hrWeighted.reduce((sum, w) => sum + w.hr * w.min, 0) / hrWeighted.reduce((sum, w) => sum + w.min, 0))
      : null;

  const hardSessions = sessions.filter(isHardCardioSession);
  const lastSession = sessions[0] ?? null;
  const lastHardSession = hardSessions[0] ?? null;

  const hoursSince = (isoDate: string, durationMin: number) => {
    const end = new Date(isoDate + 'T12:00:00');
    end.setMinutes(end.getMinutes() + durationMin);
    return Math.max(0, (Date.now() - end.getTime()) / 3_600_000);
  };

  return {
    weeklyMinutes,
    weeklyDistanceKm: {
      run: Math.round(weeklyDistanceKm.run * 10) / 10,
      ride: Math.round(weeklyDistanceKm.ride * 10) / 10,
      swim: Math.round(weeklyDistanceKm.swim * 10) / 10,
    },
    weeklyAvgHr,
    hardSessionDays7d: hardDays.size,
    hoursSinceLastSession: lastSession
      ? Math.round(hoursSince(lastSession.date, lastSession.durationMin) * 10) / 10
      : null,
    hoursSinceLastHardCardio: lastHardSession
      ? Math.round(hoursSince(lastHardSession.date, lastHardSession.durationMin) * 10) / 10
      : null,
    lastSession,
    lastHardSession,
  };
}

/**
 * Build cardio snapshot from WHOOP workouts only (no Strava).
 * Used when WHOOP is connected but Strava is not.
 */
export function buildCardioFromWhoopWorkouts(
  whoopWorkoutsByDay: WhoopWorkoutsByDay,
  referenceDate: string
): CardioSnapshot {
  const sessions: CardioSession[] = [];
  for (const [date, workouts] of Object.entries(whoopWorkoutsByDay)) {
    for (const w of workouts) {
      if (!isWhoopCardioWorkout(w.type)) continue;
      sessions.push({
        sport: w.type,
        date,
        durationMin: w.durationMin,
        startTimeLocal: w.startTimeLocal ?? null,
        avgHr: w.avgHr ?? null,
        calories: w.calories ?? null,
        kilojoules: w.kilojoules ?? null,
      });
    }
  }
  sessions.sort(
    (a, b) => compareIsoDatesDesc(a.date, b.date) || b.durationMin - a.durationMin
  );
  const yesterday = dateDaysAgo(referenceDate, 1);
  const agg = aggregateSessions(sessions);
  return {
    connected: true,
    lastSyncAt: null,
    todaySessions: sessions.filter((s) => s.date === referenceDate),
    yesterdaySessions: sessions.filter((s) => s.date === yesterday),
    weekSessions: sessions,
    ...agg,
  };
}

/**
 * When WHOOP is connected, strip Strava sessions that duplicate WHOOP workouts/strain
 * so load rules and cardio coaching don't double-count the same effort.
 *
 * WHOOP walks/hikes are excluded from the exclusive bucket when Strava is connected —
 * Strava is the source of truth for logged workouts; WHOOP auto-detects many short walks
 * that would otherwise inflate weekly cardio minutes (e.g. 1000+ min/week).
 */
export function dedupeCardioWithWhoop(
  cardio: CardioSnapshot,
  whoopWeek: WearableDailyMetrics[],
  whoopWorkoutsByDay: WhoopWorkoutsByDay,
  referenceDate: string
): CardioSnapshot {
  if (!cardio.connected) return cardio;

  const strains = whoopStrainByDate(whoopWeek);
  const uniqueSessions: CardioSession[] = [];
  let overlapMinutes = 0;
  const overlapDistanceKm = { run: 0, ride: 0, swim: 0 };
  const matchedWhoopKeys = new Set<string>();

  for (const session of cardio.weekSessions) {
    const whoopWorkouts = whoopWorkoutsByDay[session.date] ?? [];
    const strain = strains.get(session.date) ?? null;
    if (sessionOverlapsWhoopDay(session, whoopWorkouts, strain)) {
      const matched = bestWhoopMatch(session, whoopWorkouts);
      overlapMinutes += matched
        ? Math.min(session.durationMin, matched.durationMin)
        : session.durationMin;
      if (session.distanceKm != null) {
        if (isRunSport(session.sport)) overlapDistanceKm.run += session.distanceKm;
        else if (isRideSport(session.sport)) overlapDistanceKm.ride += session.distanceKm;
        else if (isSwimSport(session.sport)) overlapDistanceKm.swim += session.distanceKm;
      }
      whoopWorkouts.forEach((w, i) => {
        if (whoopWorkoutMatchesSession(session, w)) matchedWhoopKeys.add(`${session.date}:${i}`);
      });
      continue;
    }
    uniqueSessions.push(session);
  }

  let whoopExclusiveMinutes = 0;
  for (const [day, workouts] of Object.entries(whoopWorkoutsByDay)) {
    workouts.forEach((w, i) => {
      if (matchedWhoopKeys.has(`${day}:${i}`)) return;
      if (!isWhoopCardioWorkout(w.type)) return;
      // Strava users: don't pile on WHOOP walk/hike detections (major inflation source).
      if (isWhoopWalkWorkout(w.type)) return;
      whoopExclusiveMinutes += w.durationMin;
    });
  }

  const yesterday = dateDaysAgo(referenceDate, 1);
  const agg = aggregateSessions(uniqueSessions);
  const weeklyMinutes = agg.weeklyMinutes + overlapMinutes + whoopExclusiveMinutes;

  return {
    ...cardio,
    weekSessions: uniqueSessions,
    todaySessions: uniqueSessions.filter((s) => s.date === referenceDate),
    yesterdaySessions: uniqueSessions.filter((s) => s.date === yesterday),
    overlapMinutesWithWhoop: overlapMinutes,
    weeklyMinutes,
    weeklyDistanceKm: {
      run: Math.round((agg.weeklyDistanceKm.run + overlapDistanceKm.run) * 10) / 10,
      ride: Math.round((agg.weeklyDistanceKm.ride + overlapDistanceKm.ride) * 10) / 10,
      swim: Math.round((agg.weeklyDistanceKm.swim + overlapDistanceKm.swim) * 10) / 10,
    },
    weeklyAvgHr: agg.weeklyAvgHr,
    hardSessionDays7d: agg.hardSessionDays7d,
    hoursSinceLastSession: agg.hoursSinceLastSession,
    hoursSinceLastHardCardio: agg.hoursSinceLastHardCardio,
    lastSession: agg.lastSession,
    lastHardSession: agg.lastHardSession,
  };
}

/** One hard day per calendar date — WHOOP strain OR unique Strava hard session. */
export function countDedupedHardDays(
  whoopWeek: WearableDailyMetrics[],
  cardio: CardioSnapshot
): number {
  const days = new Set<string>();

  for (const d of whoopWeek) {
    if ((d.strainScore ?? 0) >= 14) days.add(toIsoDateString(d.metricDate));
  }

  for (const s of cardio.weekSessions) {
    if (isHardCardioSession(s)) days.add(s.date);
  }

  return days.size;
}

export function whoopCapturedRecentHardLoad(
  whoopWeek: WearableDailyMetrics[],
  referenceDate: string
): boolean {
  const strains = whoopStrainByDate(whoopWeek);
  const todayStrain = strains.get(referenceDate) ?? 0;
  if (todayStrain >= 10) return true;

  const yesterday = dateDaysAgo(referenceDate, 1);
  return (strains.get(yesterday) ?? 0) >= 14;
}
