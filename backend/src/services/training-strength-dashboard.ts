import {
  emptyMuscleBucketCounts,
  MUSCLE_BUCKET_LABELS,
  MUSCLE_DISPLAY_BUCKETS,
  muscleToDisplayBucket,
  type MuscleDisplayBucket,
} from '@ai-fitness-os/shared';
import { parseMergedCardioId, parseMinutesFromMeta } from '@ai-fitness-os/shared';
import type { CardioSession } from '@ai-fitness-os/shared';
import { buildTodayActivities, type TodayActivity } from './today-activities';
import { buildHistoryDay, isExcludedFromTrainingWeeklyActivity, loadHistoryBatch } from './training-dashboard';
import { formatExerciseDisplayName } from './exercise-display';
import type { WhoopWorkoutLink, StravaSessionLink } from './activity-wearable-sync';
import { durationTolerance, sportFamily } from './wearable-dedup';
import type { WhoopWorkoutDetail } from './whoop-detail';
import { query } from '../db/client';
import { toIsoDateString, toTimestampString } from '../utils/dates';
import { weekStartMonday } from './running-dashboard';

export interface MuscleBucketStats {
  bucket: MuscleDisplayBucket;
  label: string;
  sets: number;
  volumeKg: number;
  sessions: number;
}

export interface TrainingPeriodStats {
  strengthSessions: number;
  totalVolumeKg: number;
  totalSets: number;
  liftingMin: number;
  cardioMinutes: number;
  activityCount: number;
  avgFatigue: number | null;
}

export interface TrainingWeekOverWeek {
  volumeKgDelta: number;
  sessionsDelta: number;
  liftingMinDelta: number;
  setsDelta: number;
  volumeChangePct: number | null;
}

export interface TrainingWeeklyTarget {
  volumeKgGoal: number | null;
  volumeKgRemaining: number | null;
  sessionsGoal: number | null;
  volumeGoalNote: string;
}

export interface TrainingWeekDaySession {
  date: string;
  title: string;
  volumeKg: number;
  sets: number;
  durationMin: number;
  startTime: string | null;
}

export interface TrainingWeekExerciseSet {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  volumeKg: number;
  isWarmup: boolean;
}

export interface TrainingWeekDayExercise {
  date: string;
  workoutId: string;
  name: string;
  canonicalId: string | null;
  muscleGroups: string[];
  sets: number;
  volumeKg: number;
  topLoadKg: number | null;
  topReps: number | null;
  durationMin: number;
  startTime: string | null;
  setRows: TrainingWeekExerciseSet[];
}

export interface TrainingActivityStats {
  sessions: number;
  durationMin: number;
  distanceKm: number;
}

export interface TrainingWeekActivity {
  date: string;
  title: string;
  durationMin: number;
  distanceKm: number | null;
  stravaId: number | null;
}

export interface TrainingWeekBucket {
  weekStart: string;
  strengthSessions: number;
  totalVolumeKg: number;
  totalSets: number;
  liftingMin: number;
  activity: TrainingActivityStats;
  muscleBuckets: MuscleBucketStats[];
  volumeDeltaKg: number | null;
  daySessions: TrainingWeekDaySession[];
  dayExercises: TrainingWeekDayExercise[];
  activities: TrainingWeekActivity[];
}

export interface TrainingDashboardResponse {
  endDate: string;
  rangeDays: number;
  hasStrengthData: boolean;
  thisWeek: TrainingPeriodStats;
  lastWeek: TrainingPeriodStats;
  weekOverWeek: TrainingWeekOverWeek;
  thisWeekMuscles: MuscleBucketStats[];
  lastWeekMuscles: MuscleBucketStats[];
  weeklyTarget: TrainingWeeklyTarget;
  progressInsight: string;
  weeklyVolume: TrainingWeekBucket[];
  fourWeekAvgVolumeKg: number | null;
}

interface StrengthWorkoutRow {
  log_date: string;
  workout_type: string;
  total_volume_kg: number;
  fatigue_score: number;
  muscle_groups_json: Record<string, number>;
  duration_min: number | null;
  started_at: string | null;
  whoop_link_json: WhoopWorkoutLink | null;
  strava_link_json: StravaSessionLink | null;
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

export function strengthSessionDurationMin(
  durationMin: number | null | undefined,
  whoopLink?: unknown,
  stravaLink?: unknown
): number {
  const whoop = coerceWhoopLink(whoopLink);
  const strava = coerceStravaLink(stravaLink);
  const logged = durationMin != null ? Number(durationMin) : 0;
  if (logged > 0) return round0(logged);
  const whoopMin = whoop?.durationMin != null ? Number(whoop.durationMin) : 0;
  if (whoopMin > 0) return round0(whoopMin);
  const stravaMin = strava?.durationMin != null ? Number(strava.durationMin) : 0;
  if (stravaMin > 0) return round0(stravaMin);
  return 0;
}

export function strengthSessionStartTime(
  startedAt: unknown,
  whoopLink?: unknown,
  stravaLink?: unknown
): string | null {
  const whoop = coerceWhoopLink(whoopLink);
  const strava = coerceStravaLink(stravaLink);
  const whoopRaw = whoop?.startTimeLocal;
  const whoopStart = typeof whoopRaw === 'string' ? whoopRaw.trim() : '';
  if (whoopStart) return whoopStart;
  const stravaRaw = strava?.startTimeLocal;
  const stravaStart = typeof stravaRaw === 'string' ? stravaRaw.trim() : '';
  if (stravaStart) return stravaStart;

  const started = toTimestampString(startedAt);
  if (!started) return null;

  const t = started.indexOf('T');
  if (t >= 0 && started.length >= t + 6 && started[t + 3] === ':') {
    const hh = Number(started.slice(t + 1, t + 3));
    const mm = started.slice(t + 4, t + 6);
    if (Number.isFinite(hh)) return `${hh}:${mm}`;
  }
  return null;
}

function parseLoggedStrengthActivityIndex(activityId: string): number | null {
  const loggedOnly = activityId.match(/^logged-(\d+)$/);
  if (loggedOnly) return Number(loggedOnly[1]);
  const merged = activityId.match(/^merged-lift-(\d+)-\d+$/);
  if (merged) return Number(merged[1]);
  return null;
}

function parseWhoopStrengthActivityIndex(activityId: string): number | null {
  const m = activityId.match(/^whoop-(\d+)$/);
  if (!m) return null;
  const idx = Number(m[1]);
  return Number.isFinite(idx) && idx >= 0 ? idx : null;
}

function findStravaSessionForActivityId(
  activityId: string,
  stravaSessions: CardioSession[]
): CardioSession | null {
  if (!activityId.startsWith('strava-')) return null;
  const key = activityId.slice('strava-'.length);
  return (
    stravaSessions.find((s, i) => String(s.stravaId ?? i) === key) ??
    stravaSessions[Number(key)] ??
    null
  );
}

export function resolveStrengthActivityDuration(
  activity: TodayActivity,
  whoopWorkouts: WhoopWorkoutDetail[],
  stravaSessions: CardioSession[]
): number {
  const fromMeta = parseMinutesFromMeta(activity.meta);
  if (fromMeta != null && fromMeta > 0) return fromMeta;

  const whoopIdx = parseWhoopStrengthActivityIndex(activity.id);
  if (whoopIdx != null && whoopWorkouts[whoopIdx]?.durationMin > 0) {
    return whoopWorkouts[whoopIdx].durationMin;
  }

  const merged = activity.id.match(/^merged-lift-\d+-(\d+)$/);
  if (merged) {
    const idx = Number(merged[1]);
    if (whoopWorkouts[idx]?.durationMin > 0) return whoopWorkouts[idx].durationMin;
  }

  const strava = findStravaSessionForActivityId(activity.id, stravaSessions);
  if (strava && strava.durationMin > 0) return strava.durationMin;

  return 0;
}

function enrichExerciseDurations(
  exercises: TrainingWeekDayExercise[],
  sessions: TrainingWeekDaySession[]
): TrainingWeekDayExercise[] {
  if (!exercises.length || !sessions.length) return exercises;

  const durationByDate = new Map<string, number>();
  for (const s of sessions) {
    if (s.durationMin <= 0) continue;
    const prev = durationByDate.get(s.date) ?? 0;
    durationByDate.set(s.date, Math.max(prev, s.durationMin));
  }

  return exercises.map((ex) => {
    if (ex.durationMin > 0) return ex;
    const fallback = durationByDate.get(ex.date) ?? 0;
    return fallback > 0 ? { ...ex, durationMin: fallback } : ex;
  });
}

function sumSessionMinutesInRange(
  sessionsByWeek: Map<string, TrainingWeekDaySession[]>,
  from: string,
  to: string
): number {
  let sum = 0;
  for (const sessions of sessionsByWeek.values()) {
    for (const s of sessions) {
      if (s.date >= from && s.date <= to) sum += s.durationMin;
    }
  }
  return round0(sum);
}

async function loadWeeklyStrengthSessionsByWeek(
  userId: string,
  from: string,
  to: string
): Promise<Map<string, TrainingWeekDaySession[]>> {
  const batch = await loadHistoryBatch(userId, from, to);
  const byWeek = new Map<string, TrainingWeekDaySession[]>();

  let cur = from;
  while (cur <= to) {
    const strava = batch.stravaByDate.get(cur) ?? [];
    const logged = batch.workoutsByDate.get(cur) ?? [];
    const whoopWorkouts = batch.whoopByDate.get(cur)?.workouts ?? [];

    const activities = buildTodayActivities({
      loggedWorkouts: logged,
      stravaSessions: strava,
      whoopWorkouts,
      date: cur,
    }).filter((a) => a.kind === 'strength');

    if (activities.length > 0) {
      const ws = weekStartMonday(cur);
      const list = byWeek.get(ws) ?? [];

      for (const a of activities) {
        const loggedIdx = parseLoggedStrengthActivityIndex(a.id);
        const loggedWorkout = loggedIdx != null ? logged[loggedIdx] : null;
        const mg = loggedWorkout?.muscle_groups_json ?? {};
        const sets = loggedWorkout
          ? round0(Object.values(mg).reduce((sum, v) => sum + Number(v || 0), 0))
          : 0;

        list.push({
          date: cur,
          title: a.title,
          volumeKg: loggedWorkout ? round0(Number(loggedWorkout.total_volume_kg) || 0) : 0,
          sets,
          durationMin: round0(resolveStrengthActivityDuration(a, whoopWorkouts, strava)),
          startTime: a.startTime ?? null,
        });
      }

      byWeek.set(ws, list);
    }

    cur = dateDaysAgo(cur, -1);
  }

  for (const [ws, list] of byWeek) {
    list.sort((a, b) => b.date.localeCompare(a.date) || b.durationMin - a.durationMin);
    byWeek.set(ws, list);
  }

  return byWeek;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function round0(n: number): number {
  return Math.round(n);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Heaviest working set: highest load, then highest reps at that load. */
export function pickTopWorkingSet(
  workingSets: Array<{ loadKg: number | null; reps: number | null }>
): { loadKg: number | null; reps: number | null } {
  let best: { loadKg: number | null; reps: number | null } | null = null;

  for (const s of workingSets) {
    if (!best) {
      best = { loadKg: s.loadKg, reps: s.reps };
      continue;
    }
    const loadA = best.loadKg ?? 0;
    const loadB = s.loadKg ?? 0;
    const repsA = best.reps ?? 0;
    const repsB = s.reps ?? 0;
    if (loadB > loadA || (loadB === loadA && repsB > repsA)) {
      best = { loadKg: s.loadKg, reps: s.reps };
    }
  }

  return best ?? { loadKg: null, reps: null };
}

function isStrengthWorkoutType(type: string): boolean {
  const t = type.trim().toLowerCase();
  return t === 'lift' || t === 'strength' || t === 'weights' || t === 'gym';
}

function aggregateMuscleBuckets(workouts: StrengthWorkoutRow[]): MuscleBucketStats[] {
  const setsByBucket = emptyMuscleBucketCounts();
  const volumeByBucket = emptyMuscleBucketCounts();
  const sessionsByBucket = emptyMuscleBucketCounts();

  for (const w of workouts) {
    const mg = w.muscle_groups_json ?? {};
    const bucketSetsInWorkout = new Set<MuscleDisplayBucket>();
    const totalMuscleSets = Object.values(mg).reduce((sum, v) => sum + Number(v || 0), 0);
    const vol = Number(w.total_volume_kg) || 0;

    for (const [muscle, rawSets] of Object.entries(mg)) {
      const bucket = muscleToDisplayBucket(muscle);
      const sets = Number(rawSets) || 0;
      if (!bucket || sets <= 0) continue;
      setsByBucket[bucket] += sets;
      bucketSetsInWorkout.add(bucket);
      if (totalMuscleSets > 0) {
        volumeByBucket[bucket] += (sets / totalMuscleSets) * vol;
      }
    }

    for (const bucket of bucketSetsInWorkout) {
      sessionsByBucket[bucket] += 1;
    }
  }

  return MUSCLE_DISPLAY_BUCKETS.map((bucket) => ({
    bucket,
    label: MUSCLE_BUCKET_LABELS[bucket],
    sets: round0(setsByBucket[bucket]),
    volumeKg: round0(volumeByBucket[bucket]),
    sessions: round0(sessionsByBucket[bucket]),
  }));
}

export function aggregateMuscleBucketsFromExercises(
  exercises: Array<{ sets: number; volumeKg: number; muscleGroups: string[] }>
): MuscleBucketStats[] {
  const setsByBucket = emptyMuscleBucketCounts();
  const volumeByBucket = emptyMuscleBucketCounts();

  for (const ex of exercises) {
    if (ex.sets <= 0 && ex.volumeKg <= 0) continue;
    const buckets = new Set<MuscleDisplayBucket>();
    for (const muscle of ex.muscleGroups ?? []) {
      const bucket = muscleToDisplayBucket(muscle);
      if (bucket) buckets.add(bucket);
    }
    if (buckets.size === 0) continue;
    for (const bucket of buckets) {
      setsByBucket[bucket] += ex.sets;
      volumeByBucket[bucket] += ex.volumeKg;
    }
  }

  return MUSCLE_DISPLAY_BUCKETS.map((bucket) => ({
    bucket,
    label: MUSCLE_BUCKET_LABELS[bucket],
    sets: round0(setsByBucket[bucket]),
    volumeKg: round0(volumeByBucket[bucket]),
    sessions: 0,
  }));
}

function aggregatePeriod(
  workouts: StrengthWorkoutRow[],
  cardioMinutes: number,
  activityCount: number
): TrainingPeriodStats {
  const strength = workouts.filter((w) => isStrengthWorkoutType(w.workout_type));
  const totalVolumeKg = strength.reduce((sum, w) => sum + Number(w.total_volume_kg || 0), 0);
  const totalSets = strength.reduce((sum, w) => {
    const mg = w.muscle_groups_json ?? {};
    return sum + Object.values(mg).reduce((s, v) => s + Number(v || 0), 0);
  }, 0);
  const liftingMin = strength.reduce(
    (sum, w) => sum + strengthSessionDurationMin(w.duration_min, w.whoop_link_json, w.strava_link_json),
    0
  );
  const fatigueValues = strength.map((w) => Number(w.fatigue_score)).filter((v) => Number.isFinite(v));
  const avgFatigue =
    fatigueValues.length > 0
      ? round1(fatigueValues.reduce((a, b) => a + b, 0) / fatigueValues.length)
      : null;

  return {
    strengthSessions: strength.length,
    totalVolumeKg: round0(totalVolumeKg),
    totalSets: round0(totalSets),
    liftingMin: round0(liftingMin),
    cardioMinutes: round0(cardioMinutes),
    activityCount: round0(activityCount),
    avgFatigue,
  };
}

function buildWeekOverWeek(thisWeek: TrainingPeriodStats, lastWeek: TrainingPeriodStats): TrainingWeekOverWeek {
  const volumeKgDelta = thisWeek.totalVolumeKg - lastWeek.totalVolumeKg;
  const volumeChangePct =
    lastWeek.totalVolumeKg > 0 ? round1((volumeKgDelta / lastWeek.totalVolumeKg) * 100) : null;

  return {
    volumeKgDelta,
    sessionsDelta: thisWeek.strengthSessions - lastWeek.strengthSessions,
    liftingMinDelta: thisWeek.liftingMin - lastWeek.liftingMin,
    setsDelta: thisWeek.totalSets - lastWeek.totalSets,
    volumeChangePct,
  };
}

function fourWeekAvgVolume(weeklyVolume: TrainingWeekBucket[], currentWeekStart: string): number | null {
  const prior = weeklyVolume.filter((w) => w.weekStart < currentWeekStart && w.strengthSessions > 0);
  if (!prior.length) return null;
  const last4 = prior.slice(-4);
  return round0(last4.reduce((s, w) => s + w.totalVolumeKg, 0) / last4.length);
}

function buildWeeklyTarget(
  weeklyVolume: TrainingWeekBucket[],
  weekStart: string,
  thisWeekVolumeKg: number
): TrainingWeeklyTarget {
  const goal = fourWeekAvgVolume(weeklyVolume, weekStart);
  return {
    volumeKgGoal: goal,
    volumeKgRemaining: goal != null ? Math.max(0, goal - thisWeekVolumeKg) : null,
    sessionsGoal: goal != null ? 3 : null,
    volumeGoalNote:
      goal != null
        ? 'Based on your average weekly lifting volume over the last 4 weeks'
        : 'Log a few weeks of lifts to set a volume baseline',
  };
}

function buildProgressInsight(input: {
  thisWeek: TrainingPeriodStats;
  lastWeek: TrainingPeriodStats;
  wow: TrainingWeekOverWeek;
  weeklyTarget: TrainingWeeklyTarget;
  thisWeekMuscles: MuscleBucketStats[];
}): string {
  const { thisWeek, wow, weeklyTarget, thisWeekMuscles } = input;

  if (thisWeek.strengthSessions === 0) {
    return 'No logged lifts this week — describe a session in Coach to track volume and muscle groups.';
  }

  if (weeklyTarget.volumeKgGoal != null && thisWeek.totalVolumeKg >= weeklyTarget.volumeKgGoal) {
    return `At your 4-week volume baseline (${weeklyTarget.volumeKgGoal.toLocaleString()} kg). Add how sessions felt in Coach if you want pacing tweaks.`;
  }

  if (wow.volumeChangePct != null && wow.volumeChangePct >= 20) {
    return `Volume up ${wow.volumeChangePct}% vs last week — prioritize sleep and protein if recovery lags.`;
  }

  if (wow.volumeChangePct != null && wow.volumeChangePct <= -25 && thisWeek.strengthSessions > 0) {
    return 'Lighter week on volume — normal during travel or deload; consistency matters more than spikes.';
  }

  const hitBuckets = thisWeekMuscles.filter((m) => m.sets > 0).map((m) => m.label);
  const missing = MUSCLE_DISPLAY_BUCKETS.filter(
    (b) => !thisWeekMuscles.find((m) => m.bucket === b && m.sets > 0)
  ).map((b) => MUSCLE_BUCKET_LABELS[b]);

  if (missing.length >= 4 && hitBuckets.length <= 2) {
    return `${hitBuckets.join(' and ')} got work this week; ${missing.slice(0, 2).join(', ')} still open.`;
  }

  return `${thisWeek.strengthSessions} lift${thisWeek.strengthSessions === 1 ? '' : 's'} · ${thisWeek.totalVolumeKg.toLocaleString()} kg · ${thisWeek.totalSets} sets logged this week.`;
}

function weekEndSunday(weekStart: string): string {
  return dateDaysAgo(weekStart, -6);
}

function emptyActivityStats(): TrainingActivityStats {
  return { sessions: 0, durationMin: 0, distanceKm: 0 };
}

function aggregateActivityStats(activities: TrainingWeekActivity[]): TrainingActivityStats {
  if (activities.length === 0) return emptyActivityStats();
  return {
    sessions: activities.length,
    durationMin: round0(activities.reduce((s, a) => s + a.durationMin, 0)),
    distanceKm: round1(activities.reduce((s, a) => s + (a.distanceKm ?? 0), 0)),
  };
}

function findStravaSession(stravaSessions: CardioSession[], idxOrKey: string | number): CardioSession | undefined {
  return (
    stravaSessions.find((s) => String(s.stravaId ?? '') === String(idxOrKey)) ?? stravaSessions[Number(idxOrKey)]
  );
}

function resolveActivityMetrics(
  activity: TodayActivity,
  stravaSessions: CardioSession[]
): { durationMin: number; distanceKm: number | null; stravaId: number | null } {
  let durationMin = parseMinutesFromMeta(activity.meta) ?? 0;
  let distanceKm: number | null = null;
  let stravaId: number | null = null;

  if (activity.id.startsWith('strava-')) {
    const session = findStravaSession(stravaSessions, activity.id.slice('strava-'.length));
    if (session) {
      durationMin = session.durationMin || durationMin;
      distanceKm = session.distanceKm ?? null;
      stravaId = session.stravaId ?? null;
    }
  } else if (activity.id.startsWith('merged-cardio-')) {
    const parsed = parseMergedCardioId(activity.id);
    if (parsed && parsed.stravaIdx >= 0) {
      const session = stravaSessions[parsed.stravaIdx];
      if (session) {
        durationMin = session.durationMin || durationMin;
        distanceKm = session.distanceKm ?? null;
        stravaId = session.stravaId ?? null;
      }
    }
  } else if (
    activity.id.startsWith('merged-') &&
    !activity.id.startsWith('merged-lift-') &&
    !activity.id.startsWith('merged-cardio-')
  ) {
    const parts = activity.id.slice('merged-'.length).split('-');
    const session = findStravaSession(stravaSessions, parts.slice(0, -1).join('-'));
    if (session) {
      durationMin = session.durationMin || durationMin;
      distanceKm = session.distanceKm ?? null;
      stravaId = session.stravaId ?? null;
    }
  }

  return { durationMin: round0(durationMin), distanceKm, stravaId };
}

function activitySourcePriority(a: TodayActivity): number {
  if (a.id.startsWith('merged-cardio-')) return 40;
  if (a.id.startsWith('merged-') && !a.id.startsWith('merged-lift-')) return 30;
  if (a.id.startsWith('strava-')) return 20;
  if (a.id.startsWith('whoop-')) return 10;
  return 0;
}

function extractActivitySourceRefs(
  activity: TodayActivity,
  stravaSessions: CardioSession[]
): {
  stravaIds: Set<string | number>;
  whoopIndices: Set<number>;
  loggedCardioIndices: Set<number>;
} {
  const stravaIds = new Set<string | number>();
  const whoopIndices = new Set<number>();
  const loggedCardioIndices = new Set<number>();

  if (activity.id.startsWith('merged-cardio-')) {
    const parsed = parseMergedCardioId(activity.id);
    if (parsed) {
      if (parsed.loggedIdx >= 0) loggedCardioIndices.add(parsed.loggedIdx);
      if (parsed.whoopIdx >= 0) whoopIndices.add(parsed.whoopIdx);
      if (parsed.stravaIdx >= 0) {
        const session = stravaSessions[parsed.stravaIdx];
        if (session?.stravaId != null) stravaIds.add(session.stravaId);
        else stravaIds.add(`idx:${parsed.stravaIdx}`);
      }
    }
    return { stravaIds, whoopIndices, loggedCardioIndices };
  }

  if (
    activity.id.startsWith('merged-') &&
    !activity.id.startsWith('merged-lift-') &&
    !activity.id.startsWith('merged-cardio-')
  ) {
    const parts = activity.id.slice('merged-'.length).split('-');
    const whoopIdx = Number(parts[parts.length - 1]);
    if (Number.isFinite(whoopIdx) && whoopIdx >= 0) whoopIndices.add(whoopIdx);
    const session = findStravaSession(stravaSessions, parts.slice(0, -1).join('-'));
    if (session?.stravaId != null) stravaIds.add(session.stravaId);
    else if (session) stravaIds.add(`idx:${parts.slice(0, -1).join('-')}`);
    return { stravaIds, whoopIndices, loggedCardioIndices };
  }

  if (activity.id.startsWith('strava-')) {
    const session = findStravaSession(stravaSessions, activity.id.slice('strava-'.length));
    if (session?.stravaId != null) stravaIds.add(session.stravaId);
    else stravaIds.add(activity.id);
    return { stravaIds, whoopIndices, loggedCardioIndices };
  }

  if (activity.id.startsWith('whoop-')) {
    const whoopIdx = Number(activity.id.slice('whoop-'.length));
    if (Number.isFinite(whoopIdx) && whoopIdx >= 0) whoopIndices.add(whoopIdx);
  }

  return { stravaIds, whoopIndices, loggedCardioIndices };
}

function refsOverlap(
  a: ReturnType<typeof extractActivitySourceRefs>,
  b: ReturnType<typeof extractActivitySourceRefs>
): boolean {
  for (const id of a.stravaIds) {
    if (b.stravaIds.has(id)) return true;
  }
  for (const idx of a.whoopIndices) {
    if (b.whoopIndices.has(idx)) return true;
  }
  for (const idx of a.loggedCardioIndices) {
    if (b.loggedCardioIndices.has(idx)) return true;
  }
  return false;
}

function activitiesLikelySameSession(a: TodayActivity, b: TodayActivity): boolean {
  const durA = parseMinutesFromMeta(a.meta) ?? 0;
  const durB = parseMinutesFromMeta(b.meta) ?? 0;
  if (durA <= 0 || durB <= 0) return false;
  if (Math.abs(durA - durB) > durationTolerance(durA, durB)) return false;

  const familyA = sportFamily(a.title);
  const familyB = sportFamily(b.title);
  if (familyA && familyB && familyA !== familyB) {
    const generic = new Set(['sport']);
    if (!generic.has(familyA) && !generic.has(familyB)) return false;
  }

  return true;
}

/** Drop wearable/logged rows that describe the same session (merged-cardio wins over whoop/strava-only). */
export function dedupeTrainingWeeklyActivities(
  activities: TodayActivity[],
  stravaSessions: CardioSession[]
): TodayActivity[] {
  const sorted = [...activities].sort((a, b) => activitySourcePriority(b) - activitySourcePriority(a));
  const kept: TodayActivity[] = [];

  for (const activity of sorted) {
    const refs = extractActivitySourceRefs(activity, stravaSessions);
    const isDuplicate = kept.some((existing) => {
      const existingRefs = extractActivitySourceRefs(existing, stravaSessions);
      return refsOverlap(refs, existingRefs) || activitiesLikelySameSession(activity, existing);
    });
    if (!isDuplicate) kept.push(activity);
  }

  return kept;
}

async function loadWeeklyTrainingActivities(
  userId: string,
  from: string,
  to: string
): Promise<Map<string, TrainingWeekActivity[]>> {
  const batch = await loadHistoryBatch(userId, from, to);
  const byWeek = new Map<string, TrainingWeekActivity[]>();

  let cur = from;
  while (cur <= to) {
    const strava = batch.stravaByDate.get(cur) ?? [];
    const logged = batch.workoutsByDate.get(cur) ?? [];
    const whoop = batch.whoopByDate.get(cur);
    const dayActivities = dedupeTrainingWeeklyActivities(
      buildTodayActivities({
        loggedWorkouts: logged,
        stravaSessions: strava,
        whoopWorkouts: whoop?.workouts ?? [],
        date: cur,
      }).filter((a) => !isExcludedFromTrainingWeeklyActivity(a)),
      strava
    );

    if (dayActivities.length > 0) {
      const ws = weekStartMonday(cur);
      const list = byWeek.get(ws) ?? [];
      for (const a of dayActivities) {
        const metrics = resolveActivityMetrics(a, strava);
        list.push({
          date: cur,
          title: a.title,
          durationMin: metrics.durationMin,
          distanceKm: metrics.distanceKm,
          stravaId: metrics.stravaId,
        });
      }
      byWeek.set(ws, list);
    }

    cur = dateDaysAgo(cur, -1);
  }

  for (const [ws, list] of byWeek) {
    list.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
    byWeek.set(ws, list);
  }

  return byWeek;
}

function buildWeeklyBuckets(
  workouts: StrengthWorkoutRow[],
  exercises: TrainingWeekDayExercise[],
  activitiesByWeek: Map<string, TrainingWeekActivity[]>,
  strengthSessionsByWeek: Map<string, TrainingWeekDaySession[]>,
  weeks: number,
  endDate: string
): TrainingWeekBucket[] {
  const volumeStart = dateDaysAgo(endDate, weeks * 7 - 1);
  const inRange = workouts.filter((w) => toIsoDateString(w.log_date) >= volumeStart);

  const byWeek = new Map<string, StrengthWorkoutRow[]>();
  for (const w of inRange) {
    const d = toIsoDateString(w.log_date);
    const ws = weekStartMonday(d);
    const list = byWeek.get(ws) ?? [];
    list.push(w);
    byWeek.set(ws, list);
  }

  const weekStarts: string[] = [];
  let cur = weekStartMonday(volumeStart);
  const endWeek = weekStartMonday(endDate);
  while (cur <= endWeek) {
    weekStarts.push(cur);
    cur = dateDaysAgo(cur, -7);
  }

  let prevVolume: number | null = null;
  return weekStarts.map((weekStart) => {
    const weekWorkouts = byWeek.get(weekStart) ?? [];
    const strength = weekWorkouts.filter((w) => isStrengthWorkoutType(w.workout_type));
    const totalVolumeKg = round0(strength.reduce((s, w) => s + Number(w.total_volume_kg || 0), 0));
    const totalSets = round0(
      strength.reduce((sum, w) => {
        const mg = w.muscle_groups_json ?? {};
        return sum + Object.values(mg).reduce((s, v) => s + Number(v || 0), 0);
      }, 0)
    );
    const liftingMin = round0(
      (strengthSessionsByWeek.get(weekStart) ?? []).reduce((s, session) => s + session.durationMin, 0)
    );
    const volumeDeltaKg = prevVolume != null ? totalVolumeKg - prevVolume : null;
    prevVolume = totalVolumeKg;

    const daySessions = strengthSessionsByWeek.get(weekStart) ?? [];

    const weekEnd = weekEndSunday(weekStart);
    const dayExercises = enrichExerciseDurations(
      exercises.filter((e) => e.date >= weekStart && e.date <= weekEnd),
      daySessions
    ).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));

    const weekActivities = activitiesByWeek.get(weekStart) ?? [];

    const muscleBuckets =
      dayExercises.length > 0
        ? aggregateMuscleBucketsFromExercises(
            dayExercises.map((e) => ({
              sets: e.sets,
              volumeKg: e.volumeKg,
              muscleGroups: e.muscleGroups,
            }))
          )
        : aggregateMuscleBuckets(strength);

    return {
      weekStart,
      strengthSessions: daySessions.length > 0 ? daySessions.length : strength.length,
      totalVolumeKg,
      totalSets,
      liftingMin,
      activity: aggregateActivityStats(weekActivities),
      muscleBuckets: muscleBuckets,
      volumeDeltaKg,
      daySessions,
      dayExercises,
      activities: weekActivities,
    };
  });
}

async function loadStrengthWorkouts(userId: string, from: string, to: string): Promise<StrengthWorkoutRow[]> {
  const rows = await query<StrengthWorkoutRow>(
    `SELECT dl.log_date, w.workout_type, w.total_volume_kg, w.fatigue_score, w.muscle_groups_json,
            w.duration_min, w.started_at, w.whoop_link_json, w.strava_link_json
     FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3
     ORDER BY dl.log_date ASC, w.started_at ASC`,
    [userId, from, to]
  );
  return rows.map((r) => ({
    ...r,
    log_date: toIsoDateString(r.log_date),
    muscle_groups_json: r.muscle_groups_json ?? {},
    total_volume_kg: Number(r.total_volume_kg),
    fatigue_score: Number(r.fatigue_score),
    duration_min: r.duration_min != null ? Number(r.duration_min) : null,
    started_at: toTimestampString(r.started_at),
    whoop_link_json: coerceWhoopLink(r.whoop_link_json),
    strava_link_json: coerceStravaLink(r.strava_link_json),
  }));
}

async function loadStrengthExerciseRows(
  userId: string,
  from: string,
  to: string
): Promise<TrainingWeekDayExercise[]> {
  const exerciseRows = await query<{
    log_date: string;
    workout_id: string;
    duration_min: number | null;
    started_at: unknown;
    whoop_link_json: WhoopWorkoutLink | null;
    strava_link_json: StravaSessionLink | null;
    workout_exercise_id: string;
    exercise_name: string;
    exercise_canonical_id: string | null;
    muscle_groups: string[];
  }>(
    `SELECT dl.log_date, w.id AS workout_id, w.duration_min, w.started_at, w.whoop_link_json, w.strava_link_json,
            we.id AS workout_exercise_id, we.exercise_name, we.exercise_canonical_id, we.muscle_groups
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1
       AND dl.log_date >= $2
       AND dl.log_date <= $3
       AND w.workout_type NOT IN ('cardio', 'walk', 'sport')
       AND NOT (w.tags @> ARRAY['manual_burn']::text[])
     ORDER BY dl.log_date DESC, w.started_at DESC, we.order_index ASC`,
    [userId, from, to]
  );

  if (!exerciseRows.length) return [];

  const exIds = exerciseRows.map((r) => r.workout_exercise_id);
  const setRows = await query<{
    workout_exercise_id: string;
    set_number: number;
    reps: number | null;
    load_kg: number | null;
    is_warmup: boolean;
  }>(
    `SELECT workout_exercise_id, set_number, reps, load_kg, is_warmup
     FROM sets
     WHERE workout_exercise_id = ANY($1)
     ORDER BY set_number ASC`,
    [exIds]
  );

  const setsByExercise = new Map<string, TrainingWeekExerciseSet[]>();
  for (const s of setRows) {
    const reps = s.reps != null ? Number(s.reps) : null;
    const loadKg = s.load_kg != null ? Number(s.load_kg) : null;
    if ((reps == null || reps <= 0) && (loadKg == null || loadKg <= 0)) continue;
    const volumeKg = round0((loadKg ?? 0) * (reps ?? 0));
    const list = setsByExercise.get(s.workout_exercise_id) ?? [];
    list.push({
      setNumber: Number(s.set_number) || list.length + 1,
      reps,
      loadKg,
      volumeKg,
      isWarmup: Boolean(s.is_warmup),
    });
    setsByExercise.set(s.workout_exercise_id, list);
  }

  return exerciseRows
    .map((row) => {
      const allSets = setsByExercise.get(row.workout_exercise_id) ?? [];
      const workingSets = allSets.filter((s) => !s.isWarmup);
      const sets = workingSets.length;
      const volumeKg = round0(workingSets.reduce((sum, s) => sum + s.volumeKg, 0));
      const top = pickTopWorkingSet(workingSets);
      const topLoadKg = top.loadKg != null && top.loadKg > 0 ? top.loadKg : null;
      const topReps = top.reps != null && top.reps > 0 ? top.reps : null;
      const durationMin = strengthSessionDurationMin(
        row.duration_min,
        row.whoop_link_json,
        row.strava_link_json
      );
      const startTime = strengthSessionStartTime(row.started_at, row.whoop_link_json, row.strava_link_json);
      return {
        date: toIsoDateString(row.log_date),
        workoutId: row.workout_id,
        name: formatExerciseDisplayName(row.exercise_name, row.exercise_canonical_id),
        canonicalId: row.exercise_canonical_id,
        muscleGroups: row.muscle_groups ?? [],
        sets,
        volumeKg,
        topLoadKg,
        topReps,
        durationMin,
        startTime,
        setRows: workingSets,
      };
    })
    .filter((e) => e.sets > 0 || e.volumeKg > 0);
}

async function loadCardioActivityCounts(
  userId: string,
  from: string,
  to: string
): Promise<Map<string, { cardioMinutes: number; activityCount: number }>> {
  const batch = await loadHistoryBatch(userId, from, to);
  const map = new Map<string, { cardioMinutes: number; activityCount: number }>();

  let cur = from;
  while (cur <= to) {
    const day = buildHistoryDay(cur, batch);
    map.set(cur, { cardioMinutes: day.cardioMinutes, activityCount: day.activityCount });
    cur = dateDaysAgo(cur, -1);
  }
  return map;
}

function sumCardioForRange(
  activityByDate: Map<string, { cardioMinutes: number; activityCount: number }>,
  from: string,
  to: string
): { cardioMinutes: number; activityCount: number } {
  let cardioMinutes = 0;
  let activityCount = 0;
  let cur = from;
  while (cur <= to) {
    const row = activityByDate.get(cur);
    if (row) {
      cardioMinutes += row.cardioMinutes;
      activityCount += row.activityCount;
    }
    cur = dateDaysAgo(cur, -1);
  }
  return { cardioMinutes, activityCount };
}

export async function buildTrainingDashboard(
  userId: string,
  endDate: string,
  rangeDays = 90
): Promise<TrainingDashboardResponse> {
  const feedDays = Math.min(180, Math.max(14, rangeDays));
  const weekStart = weekStartMonday(endDate);
  const lastWeekStart = dateDaysAgo(weekStart, 7);
  const lastWeekEnd = dateDaysAgo(weekStart, 1);
  const volumeStart = dateDaysAgo(endDate, 8 * 7 - 1);

  const [workouts, activityByDate, exerciseRows, activitiesByWeek, strengthSessionsByWeek] = await Promise.all([
    loadStrengthWorkouts(userId, volumeStart, endDate),
    loadCardioActivityCounts(userId, weekStart, endDate),
    loadStrengthExerciseRows(userId, volumeStart, endDate),
    loadWeeklyTrainingActivities(userId, volumeStart, endDate),
    loadWeeklyStrengthSessionsByWeek(userId, volumeStart, endDate),
  ]);

  const lastWeekActivity = await loadCardioActivityCounts(userId, lastWeekStart, lastWeekEnd);

  const thisWeekWorkouts = workouts.filter((w) => w.log_date >= weekStart && w.log_date <= endDate);
  const lastWeekWorkouts = workouts.filter((w) => w.log_date >= lastWeekStart && w.log_date <= lastWeekEnd);

  const thisWeekCardio = sumCardioForRange(activityByDate, weekStart, endDate);
  const lastWeekCardio = sumCardioForRange(lastWeekActivity, lastWeekStart, lastWeekEnd);

  const thisWeek = {
    ...aggregatePeriod(thisWeekWorkouts, thisWeekCardio.cardioMinutes, thisWeekCardio.activityCount),
    liftingMin: sumSessionMinutesInRange(strengthSessionsByWeek, weekStart, endDate),
  };
  const lastWeek = {
    ...aggregatePeriod(lastWeekWorkouts, lastWeekCardio.cardioMinutes, lastWeekCardio.activityCount),
    liftingMin: sumSessionMinutesInRange(strengthSessionsByWeek, lastWeekStart, lastWeekEnd),
  };
  const weekOverWeek = buildWeekOverWeek(thisWeek, lastWeek);
  const weeklyVolume = buildWeeklyBuckets(
    workouts,
    exerciseRows,
    activitiesByWeek,
    strengthSessionsByWeek,
    8,
    endDate
  );
  const thisWeekMuscles = weeklyVolume.find((w) => w.weekStart === weekStart)?.muscleBuckets ?? [];
  const lastWeekMuscles = weeklyVolume.find((w) => w.weekStart === lastWeekStart)?.muscleBuckets ?? [];
  const fourWeekAvgVolumeKg = fourWeekAvgVolume(weeklyVolume, weekStart);
  const weeklyTarget = buildWeeklyTarget(weeklyVolume, weekStart, thisWeek.totalVolumeKg);
  const progressInsight = buildProgressInsight({
    thisWeek,
    lastWeek,
    wow: weekOverWeek,
    weeklyTarget,
    thisWeekMuscles,
  });

  const hasStrengthData =
    workouts.some((w) => isStrengthWorkoutType(w.workout_type)) ||
    sumSessionMinutesInRange(strengthSessionsByWeek, volumeStart, endDate) > 0;

  return {
    endDate,
    rangeDays: feedDays,
    hasStrengthData,
    thisWeek,
    lastWeek,
    weekOverWeek,
    thisWeekMuscles,
    lastWeekMuscles,
    weeklyTarget,
    progressInsight,
    weeklyVolume,
    fourWeekAvgVolumeKg,
  };
}
