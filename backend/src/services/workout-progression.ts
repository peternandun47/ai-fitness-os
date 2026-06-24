import { query, queryOne } from '../db/client';
import { spacesToUnderscore } from '@ai-fitness-os/shared';
import {
  compareProgression,
  formatProgressionNote,
  type ParsedWorkoutSession,
} from './workout-parser';

async function loadWorkoutExercises(workoutId: string): Promise<ParsedWorkoutSession['exercises']> {
  const exerciseRows = await query<{
    exercise_name: string;
    exercise_canonical_id: string | null;
    muscle_groups: string[];
  }>(
    `SELECT exercise_name, exercise_canonical_id, muscle_groups
     FROM workout_exercises WHERE workout_id = $1 ORDER BY order_index ASC`,
    [workoutId]
  );

  if (!exerciseRows.length) return [];

  const exercises: ParsedWorkoutSession['exercises'] = [];
  for (const ex of exerciseRows) {
    const setRows = await query<{
      reps: number | null;
      load_kg: number | null;
      rpe: number | null;
      is_warmup: boolean;
      is_failure: boolean;
      is_drop_set: boolean;
      side: string | null;
    }>(
      `SELECT s.reps, s.load_kg, s.rpe, s.is_warmup, s.is_failure, s.is_drop_set, s.side
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.workout_id = $1 AND we.exercise_name = $2
       ORDER BY s.set_number ASC`,
      [workoutId, ex.exercise_name]
    );

    exercises.push({
      name: ex.exercise_name,
      canonicalId: ex.exercise_canonical_id ?? spacesToUnderscore(ex.exercise_name.toLowerCase()),
      muscleGroups: ex.muscle_groups ?? [],
      fatigueWeight: 1.5,
      sets: setRows.map((s) => ({
        reps: s.reps ?? undefined,
        loadKg: s.load_kg != null ? Number(s.load_kg) : undefined,
        rpe: s.rpe ?? undefined,
        isWarmup: s.is_warmup,
        isFailure: s.is_failure,
        isDropSet: s.is_drop_set,
        side: (s.side as 'left' | 'right' | 'both' | undefined) ?? undefined,
      })),
    });
  }

  return exercises;
}

export async function getPreviousWorkoutSession(
  userId: string,
  workoutType: string,
  beforeDate: string
): Promise<ParsedWorkoutSession | null> {
  const row = await queryOne<{
    id: string;
    workout_type: string;
    total_volume_kg: number;
    fatigue_score: number;
    muscle_groups_json: Record<string, number>;
    tags: string[];
    rpe_session_avg: number | null;
  }>(
    `SELECT w.id, w.workout_type, w.total_volume_kg, w.fatigue_score, w.muscle_groups_json, w.tags, w.rpe_session_avg
     FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE w.user_id = $1 AND w.workout_type = $2 AND dl.log_date < $3
     ORDER BY dl.log_date DESC, w.started_at DESC
     LIMIT 1`,
    [userId, workoutType, beforeDate]
  );

  if (!row) return null;

  const exercises = await loadWorkoutExercises(row.id);

  return {
    exercises,
    workoutType: row.workout_type as ParsedWorkoutSession['workoutType'],
    tags: row.tags ?? [],
    totalVolumeKg: Number(row.total_volume_kg),
    fatigueScore: Number(row.fatigue_score),
    muscleGroups: row.muscle_groups_json ?? {},
    rpeSessionAvg: row.rpe_session_avg != null ? Number(row.rpe_session_avg) : null,
    needsClarification: [],
    durationMin: null,
    rawSummary: null,
  };
}

export async function loadTodayProgressionNote(userId: string, date: string): Promise<string | null> {
  const latest = await queryOne<{
    workout_type: string;
    total_volume_kg: number;
    fatigue_score: number;
    muscle_groups_json: Record<string, number>;
    tags: string[];
    rpe_session_avg: number | null;
  }>(
    `SELECT w.workout_type, w.total_volume_kg, w.fatigue_score, w.muscle_groups_json, w.tags, w.rpe_session_avg
     FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE w.user_id = $1 AND dl.log_date = $2
     ORDER BY w.started_at DESC
     LIMIT 1`,
    [userId, date]
  );

  if (!latest || latest.workout_type === 'cardio' || latest.workout_type === 'walk' || latest.workout_type === 'sport') {
    return null;
  }

  const current: ParsedWorkoutSession = {
    exercises: [],
    workoutType: latest.workout_type as ParsedWorkoutSession['workoutType'],
    tags: latest.tags ?? [],
    totalVolumeKg: Number(latest.total_volume_kg),
    fatigueScore: Number(latest.fatigue_score),
    muscleGroups: latest.muscle_groups_json ?? {},
    rpeSessionAvg: latest.rpe_session_avg != null ? Number(latest.rpe_session_avg) : null,
    needsClarification: [],
    durationMin: null,
    rawSummary: null,
  };

  const previous = await getPreviousWorkoutSession(userId, latest.workout_type, date);
  return formatProgressionNote(latest.workout_type, compareProgression(current, previous));
}
