import type { CardioSession, DayType } from '@ai-fitness-os/shared';
import { parseMergedCardioId, parseMinutesFromMeta, underscoreToSpace } from '@ai-fitness-os/shared';
import { query } from '../db/client';
import { getTodayState } from './ledger';
import { buildTodayActivities, type TodayActivity } from './today-activities';
import { formatExerciseDisplayName } from './exercise-display';
import { isStrengthWhoopSport, coerceWhoopLink, coerceStravaLink, type StravaSessionLink, type WhoopWorkoutLink } from './activity-wearable-sync';
import {
  formatCardioSummary,
  isCardioSport,
  isWalkSport,
  toCardioSession,
  type ImportedWorkoutRow,
} from './cardio-context';
import { getWhoopDayDetail, mapWhoopWorkoutsFromJson, type WhoopWorkoutDetail } from './whoop-detail';

export type TrainingWhoopDetail = WhoopWorkoutDetail;
import { getWearableCoachingSnapshot } from './wearable-coaching';
import { getUserTimezone } from '../utils/athlete-date';
import { toAthleteDateString, toIsoDateString, localDateInTimezone } from '../utils/dates';

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** WHOOP sync often stores the same workout on multiple metric_date rows — dedupe and bucket by real start time. */
export function rebuildWhoopByActivityDate(
  whoopRows: Array<{
    metric_date: string;
    strain_score: number | null;
    recovery_score: number | null;
    workouts_imported_json: Array<Record<string, unknown>> | null;
  }>,
  timezone: string
): Map<string, { strain: number | null; recovery: number | null; workouts: WhoopWorkoutDetail[] }> {
  const strainByMetricDate = new Map<string, { strain: number | null; recovery: number | null }>();
  for (const r of whoopRows) {
    const d = toAthleteDateString(r.metric_date, timezone);
    strainByMetricDate.set(d, {
      strain: numOrNull(r.strain_score),
      recovery: numOrNull(r.recovery_score),
    });
  }

  const seenWhoopIds = new Set<string>();
  const workoutsByActivityDate = new Map<string, WhoopWorkoutDetail[]>();

  for (const r of whoopRows) {
    const fallbackDate = toAthleteDateString(r.metric_date, timezone);
    for (const raw of r.workouts_imported_json ?? []) {
      const whoopId = typeof raw.whoopId === 'string' ? raw.whoopId : '';
      if (whoopId) {
        if (seenWhoopIds.has(whoopId)) continue;
        seenWhoopIds.add(whoopId);
      }

      const workout = mapWhoopWorkoutsFromJson([raw])[0];
      const startRaw = typeof raw.startTimeLocal === 'string' ? raw.startTimeLocal.trim() : '';
      const activityDate =
        startRaw.includes('T') && !Number.isNaN(new Date(startRaw).getTime())
          ? localDateInTimezone(new Date(startRaw), timezone)
          : fallbackDate;

      const list = workoutsByActivityDate.get(activityDate) ?? [];
      list.push(workout);
      workoutsByActivityDate.set(activityDate, list);
    }
  }

  const allDates = new Set([...strainByMetricDate.keys(), ...workoutsByActivityDate.keys()]);
  const out = new Map<string, { strain: number | null; recovery: number | null; workouts: WhoopWorkoutDetail[] }>();
  for (const d of allDates) {
    out.set(d, {
      strain: strainByMetricDate.get(d)?.strain ?? null,
      recovery: strainByMetricDate.get(d)?.recovery ?? null,
      workouts: workoutsByActivityDate.get(d) ?? [],
    });
  }

  return out;
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function dateDaysAgo(iso: string, days: number): string {
  return addDays(iso, -days);
}

function listDatesDesc(from: string, to: string): string[] {
  const dates: string[] = [];
  let cur = to;
  while (cur >= from) {
    dates.push(cur);
    cur = addDays(cur, -1);
  }
  return dates;
}

export interface TrainingSetDetail {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
  isFailure: boolean;
}

export interface TrainingExerciseDetail {
  name: string;
  canonicalId: string | null;
  muscleGroups: string[];
  sets: TrainingSetDetail[];
}

export interface TrainingWorkoutDetail {
  id: string;
  type: string;
  startedAt: string;
  durationMin: number | null;
  volumeKg: number;
  fatigue: number;
  rpeAvg: number | null;
  tags: string[];
  notes: string | null;
  rawText: string | null;
  muscleGroups: Record<string, number>;
  exercises: TrainingExerciseDetail[];
  whoopLink?: TrainingWhoopDetail | null;
  stravaLink?: StravaSessionLink | null;
}

export interface TrainingCardioDetail {
  sport: string;
  date: string;
  name?: string | null;
  durationMin: number;
  elapsedMin?: number | null;
  distanceKm?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  elevationM?: number | null;
  calories?: number | null;
  relativeEffort?: number | null;
  avgCadence?: number | null;
  avgWatts?: number | null;
  kilojoules?: number | null;
  indoor?: boolean;
  commute?: boolean;
  startTimeLocal?: string | null;
  summary: string;
}

export interface TrainingActivityDetail extends TodayActivity {
  workout?: TrainingWorkoutDetail;
  cardio?: TrainingCardioDetail;
  whoop?: TrainingWhoopDetail;
}

export interface TrainingDayResponse {
  date: string;
  dayType: DayType;
  load: {
    strain: number | null;
    recovery: number | null;
    activeCalories: number | null;
    sleepHours: number | null;
    hrvMs: number | null;
    restingHr: number | null;
  };
  summary: {
    activityCount: number;
    strengthSessions: number;
    totalVolumeKg: number;
    avgFatigue: number | null;
    cardioMinutes: number;
    cardioDistanceKm: number;
    /** Runs/walks excluded from this feed (see Running page). */
    runWalkSessions: number;
  };
  activities: TrainingActivityDetail[];
}

export interface TrainingHistoryDay {
  date: string;
  dayType: DayType;
  activityCount: number;
  strengthSessions: number;
  totalVolumeKg: number;
  cardioMinutes: number;
  cardioDistanceKm: number;
  strain: number | null;
  recovery: number | null;
  previewTitles: string[];
}

export interface TrainingHistoryResponse {
  from: string;
  to: string;
  days: TrainingHistoryDay[];
  totals: {
    activityCount: number;
    totalVolumeKg: number;
    cardioMinutes: number;
    cardioDistanceKm: number;
    avgStrain: number | null;
  };
}

function cardioToDetail(session: CardioSession): TrainingCardioDetail {
  return {
    sport: session.sport,
    date: session.date,
    name: session.name,
    durationMin: session.durationMin,
    elapsedMin: session.elapsedMin,
    distanceKm: session.distanceKm,
    avgHr: session.avgHr,
    maxHr: session.maxHr,
    avgPaceMinPerKm: session.avgPaceMinPerKm,
    avgSpeedKmh: session.avgSpeedKmh,
    maxSpeedKmh: session.maxSpeedKmh,
    elevationM: session.elevationM,
    calories: session.calories,
    relativeEffort: session.relativeEffort,
    avgCadence: session.avgCadence,
    avgWatts: session.avgWatts,
    kilojoules: session.kilojoules,
    indoor: session.indoor ?? undefined,
    commute: session.commute ?? undefined,
    startTimeLocal: session.startTimeLocal,
    summary: formatCardioSummary(session),
  };
}

async function getDetailedWorkouts(userId: string, date: string): Promise<TrainingWorkoutDetail[]> {
  const workouts = await query<{
    id: string;
    workout_type: string;
    started_at: string;
    duration_min: number | null;
    total_volume_kg: number;
    fatigue_score: number;
    rpe_session_avg: number | null;
    tags: string[];
    notes: string | null;
    raw_input_text: string | null;
    muscle_groups_json: Record<string, number>;
    whoop_link_json: TrainingWhoopDetail | null;
    strava_link_json: StravaSessionLink | null;
  }>(
    `SELECT w.id, w.workout_type, w.started_at, w.duration_min, w.total_volume_kg, w.fatigue_score,
            w.rpe_session_avg, w.tags, w.notes, w.raw_input_text, w.muscle_groups_json,
            w.whoop_link_json, w.strava_link_json
     FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2
     ORDER BY w.started_at ASC`,
    [userId, date]
  );

  if (workouts.length === 0) return [];

  const ids = workouts.map((w) => w.id);
  const exercises = await query<{
    workout_id: string;
    id: string;
    exercise_name: string;
    exercise_canonical_id: string | null;
    muscle_groups: string[];
    order_index: number;
  }>(
    `SELECT workout_id, id, exercise_name, exercise_canonical_id, muscle_groups, order_index
     FROM workout_exercises WHERE workout_id = ANY($1)
     ORDER BY order_index ASC`,
    [ids]
  );

  const exIds = exercises.map((e) => e.id);
  const setRows =
    exIds.length > 0
      ? await query<{
          workout_exercise_id: string;
          set_number: number;
          reps: number | null;
          load_kg: number | null;
          rpe: number | null;
          is_warmup: boolean;
          is_failure: boolean;
        }>(
          `SELECT workout_exercise_id, set_number, reps, load_kg, rpe, is_warmup, is_failure
           FROM sets WHERE workout_exercise_id = ANY($1)
           ORDER BY set_number ASC`,
          [exIds]
        )
      : [];

  const setsByExercise = new Map<string, TrainingSetDetail[]>();
  for (const s of setRows) {
    const list = setsByExercise.get(s.workout_exercise_id) ?? [];
    list.push({
      setNumber: s.set_number,
      reps: numOrNull(s.reps),
      loadKg: numOrNull(s.load_kg),
      rpe: numOrNull(s.rpe),
      isWarmup: Boolean(s.is_warmup),
      isFailure: Boolean(s.is_failure),
    });
    setsByExercise.set(s.workout_exercise_id, list);
  }

  const exercisesByWorkout = new Map<string, TrainingExerciseDetail[]>();
  for (const ex of exercises) {
    const list = exercisesByWorkout.get(ex.workout_id) ?? [];
    list.push({
      name: formatExerciseDisplayName(ex.exercise_name, ex.exercise_canonical_id),
      canonicalId: ex.exercise_canonical_id,
      muscleGroups: ex.muscle_groups ?? [],
      sets: setsByExercise.get(ex.id) ?? [],
    });
    exercisesByWorkout.set(ex.workout_id, list);
  }

  return workouts.map((w) => ({
    id: w.id,
    type: w.workout_type,
    startedAt: w.started_at,
    durationMin: numOrNull(w.duration_min),
    volumeKg: Number(w.total_volume_kg),
    fatigue: Number(w.fatigue_score),
    rpeAvg: numOrNull(w.rpe_session_avg),
    tags: w.tags ?? [],
    notes: w.notes,
    rawText: w.raw_input_text,
    muscleGroups: w.muscle_groups_json ?? {},
    exercises: exercisesByWorkout.get(w.id) ?? [],
    whoopLink: w.whoop_link_json,
    stravaLink: w.strava_link_json,
  }));
}

function isRunWalkTrainingActivity(activity: { kind: string; title: string }): boolean {
  if (activity.kind === 'strength') return false;
  const sport = activity.title.toLowerCase();
  if (isWalkSport(sport) || sport.includes('walk') || sport.includes('hike')) return true;
  if ((sport.includes('run') || sport.includes('jog')) && !sport.includes('weight')) return true;
  return false;
}

function isStrengthWorkoutTitle(title: string): boolean {
  const t = underscoreToSpace(title).trim().toLowerCase();
  return (
    t === 'lift' ||
    t === 'strength' ||
    t === 'weights' ||
    t === 'gym' ||
    t === 'workout' ||
    t === 'weightlifting' ||
    t === 'weight training'
  );
}

function isStrengthLikeActivityTitle(title: string): boolean {
  const t = underscoreToSpace(title).trim().toLowerCase();
  if (isStrengthWorkoutTitle(t)) return true;
  const sessionLabels = [
    'upper',
    'lower',
    'push',
    'pull',
    'legs',
    'full body',
    'hypertrophy',
    'crossfit',
    'functional fitness',
    'functional training',
    'bodybuilding',
    'powerlifting',
  ];
  if (sessionLabels.includes(t)) return true;
  return isStrengthWhoopSport(title);
}

/** Logged/merged strength uses the lift grid; WHOOP-only gym shows in Activity like rides. */
export function isExcludedFromTrainingWeeklyActivity(activity: {
  kind: string;
  title: string;
  sources?: string[];
  id?: string;
}): boolean {
  if (activity.kind === 'strength') {
    const sources = activity.sources ?? [];
    if (sources.includes('logged')) return true;
    if (activity.id?.startsWith('logged-') || activity.id?.startsWith('merged-lift-')) return true;
    return false;
  }
  if (isRunWalkTrainingActivity(activity)) return true;
  if (isStrengthLikeActivityTitle(activity.title)) return true;
  return false;
}

function partitionTrainingActivities(activities: TrainingActivityDetail[]): {
  training: TrainingActivityDetail[];
  runWalkCount: number;
} {
  const training = activities.filter((a) => !isRunWalkTrainingActivity(a));
  return { training, runWalkCount: activities.length - training.length };
}

function enrichActivities(
  activities: TodayActivity[],
  workouts: TrainingWorkoutDetail[],
  stravaSessions: CardioSession[],
  whoopWorkouts: WhoopWorkoutDetail[]
): TrainingActivityDetail[] {
  return activities.map((a) => {
    const enriched: TrainingActivityDetail = { ...a };

    if (a.id.startsWith('logged-') || a.id.startsWith('merged-lift-')) {
      const idx = Number(a.id.startsWith('merged-lift-') ? a.id.split('-')[2] : a.id.slice('logged-'.length));
      if (Number.isFinite(idx) && workouts[idx]) {
        enriched.workout = workouts[idx];
        if (workouts[idx].whoopLink) enriched.whoop = workouts[idx].whoopLink ?? undefined;
      }
      if (a.id.startsWith('merged-lift-')) {
        const wi = Number(a.id.split('-').pop());
        if (Number.isFinite(wi) && whoopWorkouts[wi] && !enriched.whoop) {
          enriched.whoop = whoopWorkouts[wi];
        }
      }
      return enriched;
    }

    if (a.id.startsWith('merged-cardio-')) {
      const parsed = parseMergedCardioId(a.id);
      if (parsed && workouts[parsed.loggedIdx]) {
        enriched.workout = workouts[parsed.loggedIdx];
        if (workouts[parsed.loggedIdx].whoopLink) {
          enriched.whoop = workouts[parsed.loggedIdx].whoopLink ?? undefined;
        }
      }
      if (parsed && parsed.whoopIdx >= 0 && whoopWorkouts[parsed.whoopIdx] && !enriched.whoop) {
        enriched.whoop = whoopWorkouts[parsed.whoopIdx];
      }
      if (parsed && parsed.stravaIdx >= 0 && stravaSessions[parsed.stravaIdx]) {
        enriched.cardio = cardioToDetail(stravaSessions[parsed.stravaIdx]);
      }
      return enriched;
    }

    if (a.id.startsWith('whoop-')) {
      const idx = Number(a.id.slice('whoop-'.length));
      if (Number.isFinite(idx) && whoopWorkouts[idx]) enriched.whoop = whoopWorkouts[idx];
      return enriched;
    }

    if (a.id.startsWith('strava-')) {
      const key = a.id.slice('strava-'.length);
      const session =
        stravaSessions.find((s) => String(s.stravaId ?? '') === key) ??
        stravaSessions[Number(key)];
      if (session) enriched.cardio = cardioToDetail(session);
      return enriched;
    }

    if (a.id.startsWith('merged-') && !a.id.startsWith('merged-lift-') && !a.id.startsWith('merged-cardio-')) {
      const parts = a.id.slice('merged-'.length).split('-');
      const wi = Number(parts[parts.length - 1]);
      if (Number.isFinite(wi) && whoopWorkouts[wi]) enriched.whoop = whoopWorkouts[wi];
      const stravaKey = parts.slice(0, -1).join('-');
      const session =
        stravaSessions.find((s) => String(s.stravaId ?? '') === stravaKey) ??
        stravaSessions.find((s, si) => String(si) === stravaKey);
      if (session) enriched.cardio = cardioToDetail(session);
      return enriched;
    }

    return enriched;
  });
}

/** Attach full workout / Strava / WHOOP payloads for activity detail UI. */
export async function enrichActivitiesForDate(
  userId: string,
  date: string,
  activities: TodayActivity[]
): Promise<TrainingActivityDetail[]> {
  if (activities.length === 0) return [];

  const [wearableSnapshot, whoopDetail, detailedWorkouts] = await Promise.all([
    getWearableCoachingSnapshot(userId, date),
    getWhoopDayDetail(userId, date),
    getDetailedWorkouts(userId, date),
  ]);

  return enrichActivities(
    activities,
    detailedWorkouts,
    wearableSnapshot.cardioRaw.todaySessions,
    whoopDetail?.workouts ?? []
  );
}

function summarizeActivities(
  activities: TodayActivity[],
  workouts: TrainingWorkoutDetail[],
  stravaSessions: CardioSession[]
): Omit<TrainingDayResponse['summary'], 'runWalkSessions'> {
  const loggedLifts = workouts.filter((w) => w.type === 'lift').length;
  const strengthSessions = Math.max(
    activities.filter((a) => a.kind === 'strength').length,
    loggedLifts
  );
  const totalVolumeKg = workouts.filter((w) => w.type === 'lift').reduce((sum, w) => sum + w.volumeKg, 0);
  const avgFatigue =
    workouts.length > 0 ? workouts.reduce((sum, w) => sum + w.fatigue, 0) / workouts.length : null;

  let cardioMinutes = 0;
  let cardioDistanceKm = 0;
  const cardioSeen = new Set<string>();

  for (const a of activities) {
    if (a.kind !== 'cardio') continue;
    if (a.id.startsWith('merged-') || a.id.startsWith('strava-')) {
      const key = a.id.startsWith('merged-') ? a.id : a.id;
      if (cardioSeen.has(key)) continue;
      cardioSeen.add(key);
    } else if (a.id.startsWith('whoop-')) {
      if (cardioSeen.has(a.id)) continue;
      cardioSeen.add(a.id);
    }

    if (a.meta) {
      const mins = parseMinutesFromMeta(a.meta);
      if (mins != null) cardioMinutes += mins;
    }
  }

  for (const s of stravaSessions) {
    if (s.distanceKm != null) cardioDistanceKm += s.distanceKm;
  }

  return {
    activityCount: activities.length,
    strengthSessions,
    totalVolumeKg: Math.round(totalVolumeKg),
    avgFatigue: avgFatigue != null ? Math.round(avgFatigue * 10) / 10 : null,
    cardioMinutes,
    cardioDistanceKm: Math.round(cardioDistanceKm * 10) / 10,
  };
}

export async function buildTrainingDay(userId: string, date: string): Promise<TrainingDayResponse> {
  const state = await getTodayState(userId, date);
  const [wearableSnapshot, whoopDetail, detailedWorkouts] = await Promise.all([
    getWearableCoachingSnapshot(userId, date),
    getWhoopDayDetail(userId, date),
    getDetailedWorkouts(userId, date),
  ]);

  const stravaSessions = wearableSnapshot.cardioRaw.todaySessions;
  const whoopWorkouts = whoopDetail?.workouts ?? [];
  const wearable = wearableSnapshot.today;
  const sleepHours =
    wearable?.sleepMin != null ? Math.round((wearable.sleepMin / 60) * 10) / 10 : null;

  const loggedRows = detailedWorkouts.map((w) => ({
    workout_type: w.type,
    total_volume_kg: w.volumeKg,
    fatigue_score: w.fatigue,
    muscle_groups_json: w.muscleGroups,
    tags: w.tags,
    raw_input_text: w.rawText,
    duration_min: w.durationMin,
    started_at: w.startedAt,
    whoop_link_json: w.whoopLink ?? null,
    strava_link_json: w.stravaLink ?? null,
  }));

  const activities = buildTodayActivities({
    loggedWorkouts: loggedRows,
    stravaSessions,
    whoopWorkouts,
    date,
  });

  const enriched = enrichActivities(activities, detailedWorkouts, stravaSessions, whoopWorkouts);
  const { training, runWalkCount } = partitionTrainingActivities(enriched);

  return {
    date,
    dayType: (state.dailyLog?.day_type ?? 'upper') as DayType,
    load: {
      strain: numOrNull(wearable?.strainScore),
      recovery: numOrNull(wearable?.recoveryScore),
      activeCalories: whoopDetail?.activeCalories ?? numOrNull(wearable?.activeCalories),
      sleepHours,
      hrvMs: numOrNull(wearable?.hrvMs),
      restingHr: numOrNull(wearable?.restingHr),
    },
    summary: {
      ...summarizeActivities(training, detailedWorkouts, stravaSessions),
      runWalkSessions: runWalkCount,
    },
    activities: training,
  };
}

interface LoggedWorkoutSummary {
  workout_type: string;
  total_volume_kg: number;
  fatigue_score: number;
  muscle_groups_json: Record<string, number>;
  tags: string[];
  raw_input_text: string | null;
  duration_min?: number | null;
  started_at?: string | null;
  estimated_calories_kcal?: number | null;
  whoop_link_json?: WhoopWorkoutLink | null;
  strava_link_json?: StravaSessionLink | null;
}

interface DayBatchData {
  dayTypes: Map<string, DayType>;
  workoutsByDate: Map<string, LoggedWorkoutSummary[]>;
  whoopByDate: Map<string, { strain: number | null; recovery: number | null; workouts: WhoopWorkoutDetail[] }>;
  stravaByDate: Map<string, CardioSession[]>;
}

export async function loadHistoryBatch(userId: string, from: string, to: string): Promise<DayBatchData> {
  const timezone = await getUserTimezone(userId);
  const [dayTypeRows, workoutRows, whoopRows, stravaRows] = await Promise.all([
    query<{ log_date: string; day_type: DayType }>(
      `SELECT log_date::text AS log_date, day_type FROM daily_logs WHERE user_id = $1 AND log_date >= $2 AND log_date <= $3`,
      [userId, from, to]
    ),
    query<{ log_date: string; workout_type: string; total_volume_kg: number; fatigue_score: number; muscle_groups_json: Record<string, number>; tags: string[]; raw_input_text: string | null; duration_min: number | null; started_at: string | null; estimated_calories_kcal: number | null; whoop_link_json: unknown; strava_link_json: unknown }>(
      `SELECT dl.log_date::text AS log_date, w.workout_type, w.total_volume_kg, w.fatigue_score, w.muscle_groups_json, w.tags, w.raw_input_text,
              w.duration_min, w.started_at, w.estimated_calories_kcal, w.whoop_link_json, w.strava_link_json
       FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
       WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3
       ORDER BY dl.log_date DESC, w.started_at ASC`,
      [userId, from, to]
    ),
    query<{
      metric_date: string;
      strain_score: number | null;
      recovery_score: number | null;
      workouts_imported_json: Array<Record<string, unknown>> | null;
    }>(
      `SELECT metric_date::text AS metric_date, strain_score, recovery_score, workouts_imported_json
       FROM wearable_daily_metrics
       WHERE user_id = $1 AND source = 'whoop' AND metric_date >= $2 AND metric_date <= $3
       ORDER BY metric_date DESC`,
      [userId, from, to]
    ),
    query<{ metric_date: string; workouts_imported_json: ImportedWorkoutRow[] | null }>(
      `SELECT metric_date::text AS metric_date, workouts_imported_json
       FROM wearable_daily_metrics
       WHERE user_id = $1 AND source = 'strava' AND metric_date >= $2 AND metric_date <= $3
       ORDER BY metric_date DESC`,
      [userId, from, to]
    ),
  ]);

  const dayTypes = new Map<string, DayType>();
  for (const r of dayTypeRows) dayTypes.set(toAthleteDateString(r.log_date, timezone), r.day_type);

  const workoutsByDate = new Map<string, LoggedWorkoutSummary[]>();
  for (const r of workoutRows) {
    const d = toAthleteDateString(r.log_date, timezone);
    const list = workoutsByDate.get(d) ?? [];
    list.push({
      workout_type: r.workout_type,
      total_volume_kg: Number(r.total_volume_kg),
      fatigue_score: Number(r.fatigue_score),
      muscle_groups_json: r.muscle_groups_json ?? {},
      tags: r.tags ?? [],
      raw_input_text: r.raw_input_text,
      duration_min: r.duration_min != null ? Number(r.duration_min) : null,
      started_at: r.started_at,
      estimated_calories_kcal:
        r.estimated_calories_kcal != null ? Number(r.estimated_calories_kcal) : null,
      whoop_link_json: coerceWhoopLink(r.whoop_link_json),
      strava_link_json: coerceStravaLink(r.strava_link_json),
    });
    workoutsByDate.set(d, list);
  }

  const whoopByDate = rebuildWhoopByActivityDate(whoopRows, timezone);

  const stravaByDate = new Map<string, CardioSession[]>();
  for (const r of stravaRows) {
    const d = toAthleteDateString(r.metric_date, timezone);
    const sessions: CardioSession[] = [];
    for (const w of r.workouts_imported_json ?? []) {
      if (!isCardioSport(w.type)) continue;
      sessions.push(toCardioSession(w, d));
    }
    if (sessions.length > 0) stravaByDate.set(d, sessions);
  }

  return { dayTypes, workoutsByDate, whoopByDate, stravaByDate };
}

export function buildHistoryDay(date: string, batch: DayBatchData): TrainingHistoryDay {
  const logged = batch.workoutsByDate.get(date) ?? [];
  const whoop = batch.whoopByDate.get(date);
  const strava = batch.stravaByDate.get(date) ?? [];

  const activities = buildTodayActivities({
    loggedWorkouts: logged,
    stravaSessions: strava,
    whoopWorkouts: whoop?.workouts ?? [],
  });

  let cardioMinutes = 0;
  let cardioDistanceKm = 0;
  for (const s of strava) {
    cardioMinutes += s.durationMin;
    if (s.distanceKm != null) cardioDistanceKm += s.distanceKm;
  }

  const totalVolumeKg = logged.reduce((sum, w) => sum + Number(w.total_volume_kg), 0);

  return {
    date,
    dayType: batch.dayTypes.get(date) ?? 'upper',
    activityCount: activities.length,
    strengthSessions: logged.length,
    totalVolumeKg: Math.round(totalVolumeKg),
    cardioMinutes,
    cardioDistanceKm: Math.round(cardioDistanceKm * 10) / 10,
    strain: whoop?.strain ?? null,
    recovery: whoop?.recovery ?? null,
    previewTitles: activities.slice(0, 3).map((a) => a.title),
  };
}

export function resolveHistoryRange(
  endDate: string,
  opts: { days?: number; from?: string; to?: string }
): { from: string; to: string } {
  if (opts.from && opts.to) {
    const from = opts.from.slice(0, 10);
    const to = opts.to.slice(0, 10);
    if (from > to) throw new Error('from must be on or before to');
    const span = listDatesDesc(from, to).length;
    if (span > 366) throw new Error('Date range cannot exceed 366 days');
    return { from, to };
  }

  const days = opts.days ?? 7;
  if (days < 1 || days > 366) throw new Error('days must be between 1 and 366');
  const clamped = Math.min(Math.max(Math.floor(days), 1), 366);
  return { from: dateDaysAgo(endDate, clamped - 1), to: endDate };
}

export async function buildTrainingHistory(
  userId: string,
  endDate: string,
  opts: { days?: number; from?: string; to?: string }
): Promise<TrainingHistoryResponse> {
  const { from, to } = resolveHistoryRange(endDate, opts);
  const batch = await loadHistoryBatch(userId, from, to);
  const dates = listDatesDesc(from, to);

  const days: TrainingHistoryDay[] = dates.map((d) => buildHistoryDay(d, batch));

  const strainValues = days.map((d) => d.strain).filter((v): v is number => v != null);
  const avgStrain =
    strainValues.length > 0
      ? Math.round((strainValues.reduce((a, b) => a + b, 0) / strainValues.length) * 10) / 10
      : null;

  return {
    from,
    to,
    days,
    totals: {
      activityCount: days.reduce((s, d) => s + d.activityCount, 0),
      totalVolumeKg: days.reduce((s, d) => s + d.totalVolumeKg, 0),
      cardioMinutes: days.reduce((s, d) => s + d.cardioMinutes, 0),
      cardioDistanceKm: Math.round(days.reduce((s, d) => s + d.cardioDistanceKm, 0) * 10) / 10,
      avgStrain,
    },
  };
}
