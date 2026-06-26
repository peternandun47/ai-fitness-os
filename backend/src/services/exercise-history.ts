import { EXERCISE_CANONICAL, resolveExerciseQuery } from '@ai-fitness-os/shared';
import { query } from '../db/client';

export interface ExerciseSetRecord {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
  isFailure: boolean;
  isDropSet: boolean;
}

export interface ExerciseSessionRecord {
  date: string;
  workoutId: string;
  workoutType: string;
  exerciseName: string;
  canonicalId: string | null;
  sets: ExerciseSetRecord[];
  workingSets: ExerciseSetRecord[];
  topWorkingSet: { loadKg: number; reps: number; rpe: number | null } | null;
  workingVolumeKg: number;
}

export interface ExerciseHistoryResult {
  query: string;
  canonicalId: string | null;
  displayName: string;
  matchedBy: 'catalog' | 'canonical_id' | 'name' | 'none';
  sessions: ExerciseSessionRecord[];
}

export interface ExerciseProgressionSummary {
  sessionCount: number;
  lastSession: ExerciseSessionRecord | null;
  previousSession: ExerciseSessionRecord | null;
  olderSession: ExerciseSessionRecord | null;
  bestTopSet: {
    loadKg: number;
    reps: number;
    date: string;
    estimated1Rm: number | null;
  } | null;
  topSetTrend: 'up' | 'down' | 'flat' | 'insufficient_data';
  volumeTrendPct: number | null;
}

export type PrescriptionStrategy = 'add_load' | 'add_reps' | 'maintain' | 'deload' | 'first_session';

export interface ExercisePrescription {
  strategy: PrescriptionStrategy;
  targetLoadKg: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetSets: number;
  rationale: string;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function toIsoDateString(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().split('T')[0];
}

function numOrNull(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function estimate1Rm(loadKg: number, reps: number): number | null {
  if (loadKg <= 0 || reps <= 0) return null;
  return Math.round(loadKg * (1 + reps / 30) * 10) / 10;
}

function setScore(set: ExerciseSetRecord): number {
  const load = set.loadKg ?? 0;
  const reps = set.reps ?? 0;
  return load * reps;
}

function pickTopWorkingSet(
  workingSets: ExerciseSetRecord[]
): { loadKg: number; reps: number; rpe: number | null } | null {
  let best: { loadKg: number; reps: number; rpe: number | null } | null = null;
  let bestScore = -1;

  for (const s of workingSets) {
    const load = s.loadKg ?? 0;
    const reps = s.reps ?? 0;
    if (load <= 0 || reps <= 0) continue;
    const score = load * reps;
    if (
      score > bestScore ||
      (score === bestScore && best != null && load > best.loadKg)
    ) {
      bestScore = score;
      best = { loadKg: load, reps, rpe: s.rpe };
    }
  }

  return best;
}

function workingVolumeKg(workingSets: ExerciseSetRecord[]): number {
  return Math.round(
    workingSets.reduce((sum, s) => sum + (s.loadKg ?? 0) * (s.reps ?? 0), 0)
  );
}

function buildSessionRecord(row: {
  log_date: string | Date;
  workout_id: string;
  workout_type: string;
  exercise_name: string;
  exercise_canonical_id: string | null;
  sets: ExerciseSetRecord[];
}): ExerciseSessionRecord {
  const workingSets = row.sets.filter((s) => !s.isWarmup);
  return {
    date: toIsoDateString(row.log_date),
    workoutId: row.workout_id,
    workoutType: row.workout_type,
    exerciseName: row.exercise_name,
    canonicalId: row.exercise_canonical_id,
    sets: row.sets,
    workingSets,
    topWorkingSet: pickTopWorkingSet(workingSets),
    workingVolumeKg: workingVolumeKg(workingSets),
  };
}

/** Scan message for longest catalog exercise name (catalog keys only, no regex). */
export function extractExerciseQueryFromMessage(message: string): string | null {
  const lower = message.toLowerCase();
  const keys = Object.keys(EXERCISE_CANONICAL).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (lower.includes(key)) return key;
  }
  return null;
}

/**
 * Resolve which lift to load: triage LLM output first, then catalog scan on message.
 * No regex parsing of user text.
 */
export function pickExerciseQueryForChat(opts: {
  triageQuery?: string | null;
  userMessage?: string;
}): string | null {
  const fromTriage = opts.triageQuery?.trim();
  if (fromTriage) return fromTriage;
  if (opts.userMessage?.trim()) {
    return extractExerciseQueryFromMessage(opts.userMessage);
  }
  return null;
}

export async function getExerciseHistory(
  userId: string,
  exerciseQuery: string,
  opts?: {
    beforeDate?: string;
    limitSessions?: number;
    weeks?: number;
  }
): Promise<ExerciseHistoryResult> {
  const beforeDate = opts?.beforeDate ?? new Date().toISOString().split('T')[0];
  const limitSessions = opts?.limitSessions ?? 8;
  const weeks = opts?.weeks ?? 52;
  const fromDate = dateDaysAgo(beforeDate, weeks * 7);

  const resolved = resolveExerciseQuery(exerciseQuery);
  const displayName = resolved?.displayName ?? exerciseQuery.trim();
  const canonicalId = resolved?.canonicalId ?? null;
  const namePattern = `%${displayName}%`;

  const sessionRows = await query<{
    log_date: string;
    workout_id: string;
    workout_type: string;
    workout_exercise_id: string;
    exercise_name: string;
    exercise_canonical_id: string | null;
  }>(
    `SELECT dl.log_date, w.id AS workout_id, w.workout_type,
            we.id AS workout_exercise_id, we.exercise_name, we.exercise_canonical_id
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE w.user_id = $1
       AND dl.log_date <= $2
       AND dl.log_date >= $3
       AND w.workout_type NOT IN ('cardio', 'walk', 'sport')
       AND NOT (w.tags @> ARRAY['manual_burn']::text[])
       AND (
         ($4::text IS NOT NULL AND we.exercise_canonical_id = $4)
         OR lower(trim(we.exercise_name)) = lower(trim($5))
         OR we.exercise_name ILIKE $6
       )
     ORDER BY dl.log_date DESC, w.started_at DESC, we.order_index ASC
     LIMIT $7`,
    [userId, beforeDate, fromDate, canonicalId, displayName, namePattern, limitSessions]
  );

  if (!sessionRows.length) {
    return {
      query: exerciseQuery,
      canonicalId,
      displayName,
      matchedBy: resolved ? 'catalog' : 'none',
      sessions: [],
    };
  }

  const exIds = sessionRows.map((r) => r.workout_exercise_id);
  const setRows = await query<{
    workout_exercise_id: string;
    set_number: number;
    reps: number | null;
    load_kg: number | null;
    rpe: number | null;
    is_warmup: boolean;
    is_failure: boolean;
    is_drop_set: boolean;
  }>(
    `SELECT workout_exercise_id, set_number, reps, load_kg, rpe, is_warmup, is_failure, is_drop_set
     FROM sets
     WHERE workout_exercise_id = ANY($1)
     ORDER BY set_number ASC`,
    [exIds]
  );

  const setsByExercise = new Map<string, ExerciseSetRecord[]>();
  for (const s of setRows) {
    const list = setsByExercise.get(s.workout_exercise_id) ?? [];
    list.push({
      setNumber: s.set_number,
      reps: numOrNull(s.reps),
      loadKg: numOrNull(s.load_kg),
      rpe: numOrNull(s.rpe),
      isWarmup: Boolean(s.is_warmup),
      isFailure: Boolean(s.is_failure),
      isDropSet: Boolean(s.is_drop_set),
    });
    setsByExercise.set(s.workout_exercise_id, list);
  }

  const sessions = sessionRows.map((r) =>
    buildSessionRecord({
      log_date: r.log_date,
      workout_id: r.workout_id,
      workout_type: r.workout_type,
      exercise_name: r.exercise_name,
      exercise_canonical_id: r.exercise_canonical_id,
      sets: setsByExercise.get(r.workout_exercise_id) ?? [],
    })
  );

  let matchedBy: ExerciseHistoryResult['matchedBy'] = resolved ? 'catalog' : 'name';
  if (!resolved && sessions.some((s) => s.canonicalId)) {
    matchedBy = 'canonical_id';
  }

  return {
    query: exerciseQuery,
    canonicalId: canonicalId ?? sessions[0]?.canonicalId ?? null,
    displayName: sessions[0]?.exerciseName ?? displayName,
    matchedBy,
    sessions,
  };
}

function topSetE1rm(session: ExerciseSessionRecord | null): number | null {
  if (!session?.topWorkingSet) return null;
  return estimate1Rm(session.topWorkingSet.loadKg, session.topWorkingSet.reps);
}

export function summarizeExerciseProgression(sessions: ExerciseSessionRecord[]): ExerciseProgressionSummary {
  const withData = sessions.filter((s) => s.topWorkingSet != null);
  const lastSession = withData[0] ?? null;
  const previousSession = withData[1] ?? null;
  const olderSession = withData[2] ?? null;

  let bestTopSet: ExerciseProgressionSummary['bestTopSet'] = null;
  for (const s of withData) {
    const top = s.topWorkingSet!;
    const e1rm = estimate1Rm(top.loadKg, top.reps);
    if (
      !bestTopSet ||
      (e1rm ?? 0) > (bestTopSet.estimated1Rm ?? 0) ||
      ((e1rm ?? 0) === (bestTopSet.estimated1Rm ?? 0) && top.loadKg > bestTopSet.loadKg)
    ) {
      bestTopSet = {
        loadKg: top.loadKg,
        reps: top.reps,
        date: s.date,
        estimated1Rm: e1rm,
      };
    }
  }

  let topSetTrend: ExerciseProgressionSummary['topSetTrend'] = 'insufficient_data';
  const lastE1rm = topSetE1rm(lastSession);
  const prevE1rm = topSetE1rm(previousSession);
  if (lastE1rm != null && prevE1rm != null) {
    if (lastE1rm > prevE1rm) topSetTrend = 'up';
    else if (lastE1rm < prevE1rm) topSetTrend = 'down';
    else topSetTrend = 'flat';
  }

  let volumeTrendPct: number | null = null;
  if (lastSession && previousSession && previousSession.workingVolumeKg > 0) {
    volumeTrendPct = Math.round(
      ((lastSession.workingVolumeKg - previousSession.workingVolumeKg) /
        previousSession.workingVolumeKg) *
        100
    );
  }

  return {
    sessionCount: sessions.length,
    lastSession,
    previousSession,
    olderSession,
    bestTopSet,
    topSetTrend,
    volumeTrendPct,
  };
}

export function suggestNextPrescription(
  summary: ExerciseProgressionSummary,
  opts?: { repRangeMin?: number; repRangeMax?: number; loadIncrementKg?: number }
): ExercisePrescription {
  const repMin = opts?.repRangeMin ?? 8;
  const repMax = opts?.repRangeMax ?? 12;
  const increment = opts?.loadIncrementKg ?? 2.5;
  const targetSets = summary.lastSession?.workingSets.length
    ? Math.min(Math.max(summary.lastSession.workingSets.length, 2), 5)
    : 3;

  const last = summary.lastSession;
  if (!last?.topWorkingSet) {
    return {
      strategy: 'first_session',
      targetLoadKg: null,
      targetRepsMin: repMin,
      targetRepsMax: repMax,
      targetSets: 3,
      rationale: 'No prior working sets logged — find a baseline around RPE 7–8 in the rep range.',
    };
  }

  const { loadKg, reps, rpe } = last.topWorkingSet;
  const lastE1rm = topSetE1rm(last);
  const prevE1rm = topSetE1rm(summary.previousSession);
  const priorPriorE1rm = topSetE1rm(summary.olderSession);

  if (
    lastE1rm != null &&
    prevE1rm != null &&
    priorPriorE1rm != null &&
    lastE1rm < prevE1rm &&
    prevE1rm < priorPriorE1rm
  ) {
    const deloadLoad = Math.round((loadKg * 0.9) / increment) * increment;
    return {
      strategy: 'deload',
      targetLoadKg: deloadLoad > 0 ? deloadLoad : loadKg,
      targetRepsMin: repMin,
      targetRepsMax: repMax,
      targetSets,
      rationale: `Top-set strength dipped two sessions in a row — deload to ~${deloadLoad > 0 ? deloadLoad : loadKg} kg and rebuild.`,
    };
  }

  const hitTopOfRange = reps >= repMax;
  const easyEnough = rpe == null || rpe <= 8;

  if (hitTopOfRange && easyEnough) {
    const nextLoad = Math.round((loadKg + increment) * 10) / 10;
    return {
      strategy: 'add_load',
      targetLoadKg: nextLoad,
      targetRepsMin: repMin,
      targetRepsMax: repMax,
      targetSets,
      rationale: `Hit ${loadKg} kg × ${reps} at manageable effort — try ${nextLoad} kg × ${repMin}–${repMax} today.`,
    };
  }

  const hardSet = rpe != null && rpe >= 9;
  const belowRange = reps < repMin;
  if (hardSet || belowRange) {
    return {
      strategy: 'add_reps',
      targetLoadKg: loadKg,
      targetRepsMin: repMin,
      targetRepsMax: repMax,
      targetSets,
      rationale: `Last top set was ${loadKg} kg × ${reps}${rpe != null ? ` @ RPE ${rpe}` : ''} — hold load and push +1 rep on the first working set.`,
    };
  }

  return {
    strategy: 'maintain',
    targetLoadKg: loadKg,
    targetRepsMin: repMin,
    targetRepsMax: repMax,
    targetSets,
    rationale: `Repeat ${loadKg} kg × ${reps} working sets and aim for clean reps before adding load.`,
  };
}

export function formatExerciseHistoryForChat(
  history: ExerciseHistoryResult,
  summary: ExerciseProgressionSummary
): string {
  const lines = [
    `Exercise: ${history.displayName}${history.canonicalId ? ` (canonical: ${history.canonicalId})` : ''}`,
    `Sessions found: ${summary.sessionCount}`,
  ];

  if (!history.sessions.length) {
    lines.push('No logged sessions for this exercise in range.');
    lines.push('Coach: no prior sets to cite — suggest finding a baseline at RPE 7–8 if they train this lift today.');
    return lines.join('\n');
  }

  if (summary.bestTopSet) {
    const b = summary.bestTopSet;
    lines.push(
      `Best logged top set: ${b.loadKg} kg × ${b.reps} on ${b.date}` +
        (b.estimated1Rm != null ? ` (est. 1RM ${b.estimated1Rm} kg)` : '')
    );
  }

  if (summary.volumeTrendPct != null) {
    const sign = summary.volumeTrendPct > 0 ? '+' : '';
    lines.push(`Working volume vs prior session: ${sign}${summary.volumeTrendPct}%`);
  }

  for (const session of history.sessions.slice(0, 6)) {
    lines.push('', `${session.date} (${session.workoutType}):`);
    const toShow = session.workingSets.length ? session.workingSets : session.sets;
    if (!toShow.length) {
      lines.push('  (no sets recorded)');
      continue;
    }
    for (const set of toShow) {
      lines.push(formatSetLine(set));
    }
    if (session.workingVolumeKg > 0) {
      lines.push(`  Working volume: ${session.workingVolumeKg} kg`);
    }
  }

  if (summary.topSetTrend !== 'insufficient_data' && summary.lastSession?.topWorkingSet) {
    const top = summary.lastSession.topWorkingSet;
    const prev = summary.previousSession?.topWorkingSet;
    if (prev) {
      lines.push(
        '',
        `Trend: top set ${summary.topSetTrend} (${prev.loadKg}×${prev.reps} → ${top.loadKg}×${top.reps})`
      );
    } else {
      lines.push('', `Trend: top set ${summary.topSetTrend}`);
    }
  }

  lines.push(
    '',
    'Coach: prescribe today from this history + WHOOP/soreness/injuries. Cite only logged sets and dates above for past performance; you may recommend specific load/reps/RPE for today using standard progressive overload (add load when reps at top of range with room left, add reps before load when grindy, hold or deload on regression).'
  );

  return lines.join('\n');
}

export interface RecentLoggedExercise {
  displayName: string;
  canonicalId: string | null;
  lastDate: string;
  query: string;
}

export async function listRecentLoggedExercises(
  userId: string,
  limit = 15
): Promise<RecentLoggedExercise[]> {
  const rows = await query<{
    exercise_name: string;
    exercise_canonical_id: string | null;
    last_date: string;
  }>(
    `WITH latest AS (
       SELECT
         we.exercise_name,
         we.exercise_canonical_id,
         dl.log_date,
         ROW_NUMBER() OVER (
           PARTITION BY COALESCE(we.exercise_canonical_id, lower(trim(we.exercise_name)))
           ORDER BY dl.log_date DESC, w.started_at DESC
         ) AS rn
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       JOIN daily_logs dl ON dl.id = w.daily_log_id
       WHERE w.user_id = $1
         AND w.workout_type NOT IN ('cardio', 'walk', 'sport')
         AND NOT (w.tags @> ARRAY['manual_burn']::text[])
     )
     SELECT exercise_name, exercise_canonical_id, log_date AS last_date
     FROM latest
     WHERE rn = 1
     ORDER BY last_date DESC
     LIMIT $2`,
    [userId, limit]
  );

  return rows.map((r) => {
    const resolved = r.exercise_canonical_id
      ? resolveExerciseQuery(r.exercise_canonical_id)
      : resolveExerciseQuery(r.exercise_name);
    return {
      displayName: resolved?.displayName ?? r.exercise_name,
      canonicalId: r.exercise_canonical_id ?? resolved?.canonicalId ?? null,
      lastDate: toIsoDateString(r.last_date),
      query: resolved?.canonicalId ?? r.exercise_canonical_id ?? r.exercise_name,
    };
  });
}

function formatSetLine(set: ExerciseSetRecord): string {
  const load = set.loadKg != null ? `${set.loadKg} kg` : 'bodyweight';
  const reps = set.reps != null ? ` × ${set.reps}` : '';
  const rpe = set.rpe != null ? ` @ RPE ${set.rpe}` : '';
  return `  ${load}${reps}${rpe}`;
}
