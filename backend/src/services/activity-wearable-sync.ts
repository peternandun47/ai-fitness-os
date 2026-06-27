import { parseDurationMinFromText, underscoreToSpace, type CardioSession } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { formatCardioSummary, normalizeSport } from './cardio-context';
import { sessionOverlapsWhoopWorkout } from './wearable-dedup';
import { sportFamily, durationTolerance } from './wearable-dedup';
import { getWhoopDayDetail, normalizeLocalTime, type WhoopWorkoutDetail } from './whoop-detail';
import type { WhoopZoneDurationsMs } from './hr-zones';
import { getWearableCoachingSnapshot } from './wearable-coaching';

export interface WhoopWorkoutLink {
  type: string;
  durationMin: number;
  strain: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  startTimeLocal: string | null;
  distanceKm?: number | null;
  zoneDurations?: WhoopZoneDurationsMs | null;
}

export interface StravaSessionLink {
  stravaId?: number;
  sport: string;
  name?: string | null;
  durationMin: number;
  distanceKm?: number | null;
  avgHr?: number | null;
  startTimeLocal?: string | null;
}

function coerceJsonLink<T>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object') return value as T;
  return null;
}

export function coerceWhoopLink(value: unknown): WhoopWorkoutLink | null {
  return coerceJsonLink<WhoopWorkoutLink>(value);
}

export function coerceStravaLink(value: unknown): StravaSessionLink | null {
  return coerceJsonLink<StravaSessionLink>(value);
}

export interface LoggedWorkoutForMatch {
  workout_type: string;
  duration_min?: number | null;
  started_at?: string | null;
  total_volume_kg?: number;
  fatigue_score?: number;
  raw_input_text?: string | null;
}

const STRENGTH_WHOOP_KEYS = [
  'weight',
  'strength',
  'functional',
  'crossfit',
  'weighttraining',
  'weightlifting',
  'gym',
  'powerlifting',
  'bodybuilding',
];

const CARDIO_WHOOP_FAMILIES = new Set(['run', 'ride', 'swim', 'walk', 'tennis', 'pickleball', 'cricket', 'sport']);

const CARDIO_TEXT_HINTS = [
  'run',
  'jog',
  'walk',
  'hike',
  'ride',
  'bike',
  'cycl',
  'swim',
  'tennis',
  'pickleball',
  'cricket',
  'soccer',
  'football',
  'basketball',
  'badminton',
  'squash',
  'padel',
  'km',
  'mile',
  'marathon',
  '5k',
  '10k',
];

export function isLoggedStrengthType(workoutType: string): boolean {
  return workoutType === 'lift';
}

export function isLoggedCardioType(workoutType: string): boolean {
  return workoutType === 'cardio' || workoutType === 'sport' || workoutType === 'walk';
}

export function looksLikeCardioText(text: string | null | undefined): boolean {
  if (!text?.trim()) return false;
  const s = normalizeSport(text);
  return CARDIO_TEXT_HINTS.some((k) => s.includes(k));
}

export function isStrengthWhoopSport(type: string): boolean {
  if (isWhoopCardioSport(type)) return false;
  const family = sportFamily(type);
  if (family === 'strength') return true;
  const s = normalizeSport(type);
  return STRENGTH_WHOOP_KEYS.some((k) => s.includes(k));
}

export function isWhoopCardioSport(type: string): boolean {
  const family = sportFamily(type);
  return family != null && CARDIO_WHOOP_FAMILIES.has(family);
}


export { parseDurationMinFromText } from '@ai-fitness-os/shared';

export function inferLoggedSport(logged: LoggedWorkoutForMatch): string {
  const text = normalizeSport(logged.raw_input_text ?? '');
  const hints: Array<[string, string]> = [
    ['pickleball', 'pickleball'],
    ['tennis', 'tennis'],
    ['cricket', 'cricket'],
    ['run', 'run'],
    ['jog', 'run'],
    ['walk', 'walk'],
    ['hike', 'walk'],
    ['ride', 'ride'],
    ['bike', 'ride'],
    ['cycl', 'ride'],
    ['swim', 'swim'],
    ['soccer', 'sport'],
    ['football', 'sport'],
    ['basketball', 'sport'],
    ['badminton', 'sport'],
    ['squash', 'sport'],
    ['padel', 'sport'],
  ];
  for (const [key, sport] of hints) {
    if (text.includes(key)) return sport;
  }
  if (logged.workout_type === 'walk') return 'walk';
  if (logged.workout_type === 'cardio') return 'run';
  if (logged.workout_type === 'sport') return 'sport';
  return logged.workout_type || 'activity';
}

function minutesFromIso(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getHours() * 60 + d.getMinutes();
}

function minutesFromLocalTime(time: string | null | undefined): number | null {
  const normalized = normalizeLocalTime(time);
  if (!normalized) return null;
  const [h, m] = normalized.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function timeCloseEnough(loggedStart: string | null | undefined, wearableStart: string | null | undefined): boolean {
  const a = minutesFromIso(loggedStart);
  const b = minutesFromLocalTime(wearableStart) ?? minutesFromIso(wearableStart);
  if (a == null || b == null) return true;
  const diff = Math.abs(a - b);
  return diff <= 120 || diff >= 24 * 60 - 120;
}

function loggedDurationMin(logged: LoggedWorkoutForMatch): number | null {
  if (logged.duration_min != null && logged.duration_min > 0) return logged.duration_min;
  return parseDurationMinFromText(logged.raw_input_text);
}

function sportFamiliesCompatible(loggedSport: string, wearableSport: string): boolean {
  const f1 = sportFamily(loggedSport);
  const f2 = sportFamily(wearableSport);
  if (!f1 || !f2) return true;
  if (f1 === f2) return true;
  if (f1 === 'sport' || f2 === 'sport') return true;
  return false;
}

export function loggedWorkoutOverlapsWhoop(
  logged: LoggedWorkoutForMatch,
  whoop: WhoopWorkoutDetail
): boolean {
  if (!isStrengthWhoopSport(whoop.type) || isWhoopCardioSport(whoop.type)) return false;

  const loggedDur = loggedDurationMin(logged);
  if (loggedDur != null && loggedDur > 0) {
    const diff = Math.abs(loggedDur - whoop.durationMin);
    if (diff > durationTolerance(loggedDur, whoop.durationMin)) return false;
  }

  return timeCloseEnough(logged.started_at, whoop.startTimeLocal);
}

export function whoopWorkoutMatchesLink(
  whoop: WhoopWorkoutDetail,
  link: WhoopWorkoutLink
): boolean {
  if (!sportFamiliesCompatible(whoop.type, link.type)) return false;

  if (link.durationMin > 0 && whoop.durationMin > 0) {
    const diff = Math.abs(whoop.durationMin - link.durationMin);
    if (diff > durationTolerance(whoop.durationMin, link.durationMin)) return false;
  }

  return timeCloseEnough(link.startTimeLocal, whoop.startTimeLocal);
}

export function whoopLinkToDetail(link: WhoopWorkoutLink): WhoopWorkoutDetail {
  return {
    type: link.type,
    durationMin: link.durationMin,
    strain: link.strain,
    avgHr: link.avgHr,
    maxHr: link.maxHr,
    calories: link.calories,
    startAt: null,
    startTimeLocal: link.startTimeLocal,
    distanceKm: link.distanceKm ?? null,
    zoneDurations: link.zoneDurations ?? null,
    whoopId: null,
  };
}

export function findWhoopIndexByLink(
  link: WhoopWorkoutLink,
  whoopWorkouts: WhoopWorkoutDetail[],
  alreadyMatched: Set<number>
): number {
  for (let i = 0; i < whoopWorkouts.length; i++) {
    if (alreadyMatched.has(i)) continue;
    if (whoopWorkoutMatchesLink(whoopWorkouts[i], link)) return i;
  }
  return -1;
}

export function markWhoopIndexByLink(
  link: WhoopWorkoutLink,
  whoopWorkouts: WhoopWorkoutDetail[],
  matchedWhoop: Set<number>
): void {
  const idx = findWhoopIndexByLink(link, whoopWorkouts, matchedWhoop);
  if (idx >= 0) matchedWhoop.add(idx);
}

export function loggedCardioOverlapsWhoop(
  logged: LoggedWorkoutForMatch,
  whoop: WhoopWorkoutDetail
): boolean {
  if (isStrengthWhoopSport(whoop.type) && !isWhoopCardioSport(whoop.type)) return false;

  const loggedSport = inferLoggedSport(logged);
  if (!sportFamiliesCompatible(loggedSport, whoop.type)) return false;

  const loggedDur = loggedDurationMin(logged);
  if (loggedDur != null && loggedDur > 0 && whoop.durationMin > 0) {
    const diff = Math.abs(loggedDur - whoop.durationMin);
    if (diff > durationTolerance(loggedDur, whoop.durationMin)) return false;
  }

  return timeCloseEnough(logged.started_at, whoop.startTimeLocal);
}

function loggedToCardioSession(logged: LoggedWorkoutForMatch, date: string): CardioSession {
  const durationMin = loggedDurationMin(logged) ?? 0;
  const started = logged.started_at;
  let startTimeLocal: string | null = null;
  if (started) {
    const d = new Date(started);
    if (!Number.isNaN(d.getTime())) {
      startTimeLocal = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  return {
    sport: inferLoggedSport(logged),
    date,
    durationMin,
    startTimeLocal,
  };
}

export function loggedCardioOverlapsStrava(
  logged: LoggedWorkoutForMatch,
  session: CardioSession,
  date: string
): boolean {
  const virtual = loggedToCardioSession(logged, date);
  const f1 = sportFamily(virtual.sport);
  const f2 = sportFamily(session.sport);
  if (f1 && f2 && f1 !== f2 && f1 !== 'sport' && f2 !== 'sport') return false;

  if (virtual.durationMin > 0 && session.durationMin > 0) {
    const diff = Math.abs(virtual.durationMin - session.durationMin);
    if (diff > durationTolerance(virtual.durationMin, session.durationMin)) return false;
  }

  if (!timeCloseEnough(logged.started_at, session.startTimeLocal)) return false;

  const whoopRow = {
    type: session.sport,
    durationMin: session.durationMin,
    startTimeLocal: session.startTimeLocal ?? undefined,
  };
  if (virtual.durationMin > 0 && session.durationMin > 0) {
    return sessionOverlapsWhoopWorkout(virtual, whoopRow);
  }
  return true;
}

function pickBestCandidate(
  candidates: number[],
  logged: LoggedWorkoutForMatch,
  startTimes: Array<string | null | undefined>
): number {
  if (candidates.length === 1) return candidates[0];

  const logMin = minutesFromIso(logged.started_at);
  if (logMin == null) return -1;

  let best = candidates[0];
  let bestDiff = Infinity;
  for (const idx of candidates) {
    const wMin = minutesFromLocalTime(startTimes[idx]);
    if (wMin == null) continue;
    const diff = Math.abs(logMin - wMin);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = idx;
    }
  }
  return bestDiff <= 120 ? best : -1;
}

export function findWhoopIndexForLoggedStrength(
  logged: LoggedWorkoutForMatch,
  whoopWorkouts: WhoopWorkoutDetail[],
  alreadyMatched: Set<number>
): number {
  const candidates: number[] = [];
  for (let i = 0; i < whoopWorkouts.length; i++) {
    if (alreadyMatched.has(i)) continue;
    const w = whoopWorkouts[i];
    if (!isStrengthWhoopSport(w.type) || isWhoopCardioSport(w.type)) continue;
    if (loggedWorkoutOverlapsWhoop(logged, w)) candidates.push(i);
  }
  const picked = pickBestCandidate(
    candidates,
    logged,
    candidates.map((i) => whoopWorkouts[i].startTimeLocal)
  );
  if (picked >= 0) return picked;

  let sole = -1;
  for (let i = 0; i < whoopWorkouts.length; i++) {
    if (alreadyMatched.has(i)) continue;
    const w = whoopWorkouts[i];
    if (!isStrengthWhoopSport(w.type) || isWhoopCardioSport(w.type)) continue;
    if (sole >= 0) return -1;
    sole = i;
  }
  return sole;
}

export function findWhoopIndexForLoggedCardio(
  logged: LoggedWorkoutForMatch,
  whoopWorkouts: WhoopWorkoutDetail[],
  alreadyMatched: Set<number>
): number {
  const candidates: number[] = [];
  for (let i = 0; i < whoopWorkouts.length; i++) {
    if (alreadyMatched.has(i)) continue;
    const w = whoopWorkouts[i];
    if (isStrengthWhoopSport(w.type) && !isWhoopCardioSport(w.type)) continue;
    if (loggedCardioOverlapsWhoop(logged, w)) candidates.push(i);
  }
  return pickBestCandidate(
    candidates,
    logged,
    candidates.map((i) => whoopWorkouts[i].startTimeLocal)
  );
}

/** @deprecated use findWhoopIndexForLoggedStrength or findWhoopIndexForLoggedCardio */
export function findWhoopIndexForLogged(
  logged: LoggedWorkoutForMatch,
  whoopWorkouts: WhoopWorkoutDetail[],
  alreadyMatched: Set<number>
): number {
  return findWhoopIndexForLoggedStrength(logged, whoopWorkouts, alreadyMatched);
}

export function findStravaIndexForLogged(
  logged: LoggedWorkoutForMatch,
  stravaSessions: CardioSession[],
  alreadyMatched: Set<number>,
  date: string
): number {
  const candidates: number[] = [];
  for (let i = 0; i < stravaSessions.length; i++) {
    if (alreadyMatched.has(i)) continue;
    if (loggedCardioOverlapsStrava(logged, stravaSessions[i], date)) candidates.push(i);
  }
  return pickBestCandidate(
    candidates,
    logged,
    candidates.map((i) => stravaSessions[i].startTimeLocal)
  );
}

export function isStrengthStravaSport(sport: string): boolean {
  return sportFamily(sport) === 'strength';
}

export function loggedStrengthOverlapsStrava(
  logged: LoggedWorkoutForMatch,
  session: CardioSession
): boolean {
  if (!isStrengthStravaSport(session.sport)) return false;

  const loggedDur = loggedDurationMin(logged);
  if (loggedDur != null && loggedDur > 0 && session.durationMin > 0) {
    const diff = Math.abs(loggedDur - session.durationMin);
    if (diff > durationTolerance(loggedDur, session.durationMin)) return false;
  }

  return timeCloseEnough(logged.started_at, session.startTimeLocal);
}

export function findStravaIndexForLoggedStrength(
  logged: LoggedWorkoutForMatch,
  stravaSessions: CardioSession[],
  alreadyMatched: Set<number>
): number {
  const candidates: number[] = [];
  for (let i = 0; i < stravaSessions.length; i++) {
    if (alreadyMatched.has(i)) continue;
    if (loggedStrengthOverlapsStrava(logged, stravaSessions[i])) candidates.push(i);
  }
  return pickBestCandidate(
    candidates,
    logged,
    candidates.map((i) => stravaSessions[i].startTimeLocal)
  );
}

export function whoopDetailToLink(whoop: WhoopWorkoutDetail): WhoopWorkoutLink {
  return {
    type: whoop.type,
    durationMin: whoop.durationMin,
    strain: whoop.strain,
    avgHr: whoop.avgHr,
    maxHr: whoop.maxHr,
    calories: whoop.calories,
    startTimeLocal: whoop.startTimeLocal,
    distanceKm: whoop.distanceKm,
    zoneDurations: whoop.zoneDurations,
  };
}

export function stravaSessionToLink(session: CardioSession): StravaSessionLink {
  return {
    stravaId: session.stravaId,
    sport: session.sport,
    name: session.name,
    durationMin: session.durationMin,
    distanceKm: session.distanceKm,
    avgHr: session.avgHr,
    startTimeLocal: session.startTimeLocal,
  };
}

export function formatMergedStrengthDetail(
  logged: LoggedWorkoutForMatch,
  whoop: WhoopWorkoutDetail
): string {
  const parts: string[] = [];
  if (logged.raw_input_text?.trim()) parts.push(logged.raw_input_text.trim());
  else parts.push(underscoreToSpace(logged.workout_type));

  const whoopBits: string[] = [];
  if (whoop.strain != null) whoopBits.push(`WHOOP strain ${whoop.strain.toFixed(1)}`);
  if (whoop.avgHr != null) whoopBits.push(`avg ${Math.round(whoop.avgHr)} bpm`);
  if (whoop.calories != null) whoopBits.push(`${Math.round(whoop.calories)} kcal`);
  if (whoopBits.length) parts.push(whoopBits.join(' · '));

  return parts.join(' · ');
}

export function formatMergedCardioDetail(
  logged: LoggedWorkoutForMatch,
  whoop?: WhoopWorkoutDetail | null,
  strava?: CardioSession | null
): string {
  const parts: string[] = [];
  if (logged.raw_input_text?.trim()) parts.push(logged.raw_input_text.trim());

  if (strava) {
    parts.push(formatCardioSummary(strava));
  }

  if (whoop) {
    const whoopBits: string[] = [];
    if (whoop.strain != null) whoopBits.push(`WHOOP strain ${whoop.strain.toFixed(1)}`);
    if (whoop.avgHr != null && !strava?.avgHr) whoopBits.push(`avg ${Math.round(whoop.avgHr)} bpm`);
    if (whoop.calories != null && !strava?.calories) whoopBits.push(`${Math.round(whoop.calories)} kcal`);
    if (whoopBits.length) parts.push(whoopBits.join(' · '));
  }

  if (!parts.length) {
    parts.push(underscoreToSpace(inferLoggedSport(logged)));
  }

  return parts.join(' · ');
}

export function cardioActivityTitle(
  logged: LoggedWorkoutForMatch,
  strava?: CardioSession | null,
  whoop?: WhoopWorkoutDetail | null
): string {
  if (strava?.name?.trim()) return strava.name.trim();
  const sport = strava?.sport ?? whoop?.type ?? inferLoggedSport(logged);
  return underscoreToSpace(sport);
}

function isLoggedStrengthSession(logged: LoggedWorkoutForMatch): boolean {
  if (isLoggedCardioType(logged.workout_type)) return false;
  if (looksLikeCardioText(logged.raw_input_text)) return false;
  return true;
}

async function collectAlreadyLinkedWhoopIndices(
  userId: string,
  date: string,
  workoutId: string,
  whoopWorkouts: WhoopWorkoutDetail[],
  selfLink: WhoopWorkoutLink | null
): Promise<Set<number>> {
  const alreadyLinked = new Set<number>();

  if (selfLink?.startTimeLocal) {
    const idx = whoopWorkouts.findIndex(
      (w) => w.startTimeLocal === selfLink.startTimeLocal && w.type === selfLink.type
    );
    if (idx >= 0) alreadyLinked.add(idx);
  }

  const otherLinked = await query<{ whoop_link_json: WhoopWorkoutLink | null }>(
    `SELECT w.whoop_link_json FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2 AND w.id != $3 AND w.whoop_link_json IS NOT NULL`,
    [userId, date, workoutId]
  );
  for (const row of otherLinked) {
    const link = row.whoop_link_json;
    if (!link) continue;
    const idx = whoopWorkouts.findIndex(
      (w) =>
        w.startTimeLocal === link.startTimeLocal &&
        w.type === link.type &&
        w.durationMin === link.durationMin
    );
    if (idx >= 0) alreadyLinked.add(idx);
  }

  return alreadyLinked;
}

async function collectAlreadyLinkedStravaIndices(
  userId: string,
  date: string,
  workoutId: string,
  stravaSessions: CardioSession[],
  selfLink: StravaSessionLink | null
): Promise<Set<number>> {
  const alreadyLinked = new Set<number>();

  if (selfLink?.stravaId != null) {
    const idx = stravaSessions.findIndex((s) => s.stravaId === selfLink.stravaId);
    if (idx >= 0) alreadyLinked.add(idx);
  }

  const otherLinked = await query<{ strava_link_json: StravaSessionLink | null }>(
    `SELECT w.strava_link_json FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2 AND w.id != $3 AND w.strava_link_json IS NOT NULL`,
    [userId, date, workoutId]
  );
  for (const row of otherLinked) {
    const link = row.strava_link_json;
    if (!link) continue;
    const idx =
      link.stravaId != null
        ? stravaSessions.findIndex((s) => s.stravaId === link.stravaId)
        : stravaSessions.findIndex(
            (s) =>
              s.sport === link.sport &&
              s.durationMin === link.durationMin &&
              s.startTimeLocal === link.startTimeLocal
          );
    if (idx >= 0) alreadyLinked.add(idx);
  }

  return alreadyLinked;
}

export interface WearableLinkResult {
  whoopLink: WhoopWorkoutLink | null;
  stravaLink: StravaSessionLink | null;
}

/** After user logs activity, attach best matching WHOOP + Strava sessions for the day. */
export async function linkLoggedWorkoutToWearables(
  userId: string,
  workoutId: string,
  date: string
): Promise<WearableLinkResult> {
  const workout = await queryOne<{
    workout_type: string;
    started_at: string;
    duration_min: number | null;
    raw_input_text: string | null;
    whoop_link_json: WhoopWorkoutLink | null;
    strava_link_json: StravaSessionLink | null;
  }>(
    `SELECT workout_type, started_at, duration_min, raw_input_text, whoop_link_json, strava_link_json
     FROM workouts WHERE id = $1 AND user_id = $2`,
    [workoutId, userId]
  );

  if (!workout) return { whoopLink: null, stravaLink: null };

  const logged: LoggedWorkoutForMatch = {
    workout_type: workout.workout_type,
    duration_min: workout.duration_min,
    started_at: workout.started_at,
    raw_input_text: workout.raw_input_text,
  };

  const [whoopDetail, wearableSnapshot] = await Promise.all([
    getWhoopDayDetail(userId, date),
    getWearableCoachingSnapshot(userId, date),
  ]);

  const whoopWorkouts = whoopDetail?.workouts ?? [];
  const stravaSessions = wearableSnapshot.cardioRaw.todaySessions;

  let whoopLink = workout.whoop_link_json;
  let stravaLink = workout.strava_link_json;

  const strength = isLoggedStrengthSession(logged);

  if (whoopWorkouts.length) {
    const alreadyLinkedWhoop = await collectAlreadyLinkedWhoopIndices(
      userId,
      date,
      workoutId,
      whoopWorkouts,
      whoopLink
    );

    const whoopIdx = strength
      ? findWhoopIndexForLoggedStrength(logged, whoopWorkouts, alreadyLinkedWhoop)
      : findWhoopIndexForLoggedCardio(logged, whoopWorkouts, alreadyLinkedWhoop);

    if (whoopIdx >= 0) {
      whoopLink = whoopDetailToLink(whoopWorkouts[whoopIdx]);
    }
  }

  if (stravaSessions.length) {
    const alreadyLinkedStrava = await collectAlreadyLinkedStravaIndices(
      userId,
      date,
      workoutId,
      stravaSessions,
      stravaLink
    );

    const stravaIdx = strength
      ? findStravaIndexForLoggedStrength(logged, stravaSessions, alreadyLinkedStrava)
      : findStravaIndexForLogged(logged, stravaSessions, alreadyLinkedStrava, date);
    if (stravaIdx >= 0) {
      stravaLink = stravaSessionToLink(stravaSessions[stravaIdx]);
    }
  }

  const durationFromWearable = whoopLink?.durationMin ?? stravaLink?.durationMin ?? null;

  if (whoopLink || stravaLink) {
    await query(
      `UPDATE workouts
       SET whoop_link_json = $1,
           strava_link_json = $2,
           duration_min = COALESCE(duration_min, $3),
           updated_at = NOW()
       WHERE id = $4`,
      [
        whoopLink ? JSON.stringify(whoopLink) : null,
        stravaLink ? JSON.stringify(stravaLink) : null,
        durationFromWearable,
        workoutId,
      ]
    );
  }

  return { whoopLink, stravaLink };
}

/** @deprecated use linkLoggedWorkoutToWearables */
export async function linkLoggedWorkoutToWhoop(
  userId: string,
  workoutId: string,
  date: string
): Promise<WhoopWorkoutLink | null> {
  const result = await linkLoggedWorkoutToWearables(userId, workoutId, date);
  return result.whoopLink;
}
