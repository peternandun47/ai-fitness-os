import { MUSCLE_GROUPS } from './fitness-catalog';
import type { MealType } from './types';
import { spacesToUnderscore } from './string-utils';

export type InjuryStatus = 'active' | 'monitor' | 'resolved';
export type PainVsSoreness = 'sore' | 'pain';

export interface SorenessEntryPayload {
  muscle_group: string;
  score: number;
  pain_vs_soreness: PainVsSoreness;
}

export interface SorenessLogPayload {
  entries: SorenessEntryPayload[];
  needs_clarification: string[];
}

export interface InjuryUpdatePayload {
  body_area: string;
  status: InjuryStatus;
  description: string;
}

export interface WorkoutSetPayload {
  reps: number | null;
  load_kg: number | null;
  rpe: number | null;
  is_warmup: boolean;
  is_failure: boolean;
  is_drop_set: boolean;
  side: 'left' | 'right' | 'both' | null;
}

export interface WorkoutExercisePayload {
  name: string;
  canonical_id: string | null;
  muscle_groups: string[];
  sets: WorkoutSetPayload[];
  notes: string | null;
}

export interface WorkoutLogPayload {
  exercises: WorkoutExercisePayload[];
  workout_type: 'lift' | 'cardio' | 'sport' | 'walk' | null;
  tags: string[];
  needs_clarification: string[];
  duration_min: number | null;
  raw_summary: string | null;
}

const INJURY_STATUSES = new Set<InjuryStatus>(['active', 'monitor', 'resolved']);
const PAIN_TYPES = new Set<PainVsSoreness>(['sore', 'pain']);
const WORKOUT_TYPES = new Set<NonNullable<WorkoutLogPayload['workout_type']>>([
  'lift',
  'cardio',
  'sport',
  'walk',
]);

function clampScore(n: number): number {
  return Math.max(0, Math.min(10, Math.round(n)));
}

function normalizeMuscleGroup(value: string): string | null {
  const key = spacesToUnderscore(value.toLowerCase().trim());
  if ((MUSCLE_GROUPS as readonly string[]).includes(key)) return key;
  return null;
}

export function parseSorenessLogPayload(raw: unknown): SorenessLogPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.entries)) return null;

  const entries: SorenessEntryPayload[] = [];
  for (const item of o.entries) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const muscle = typeof e.muscle_group === 'string' ? normalizeMuscleGroup(e.muscle_group) : null;
    const score = Number(e.score);
    const pain = e.pain_vs_soreness;
    if (!muscle || !Number.isFinite(score)) continue;
    if (pain !== 'sore' && pain !== 'pain') continue;
    entries.push({
      muscle_group: muscle,
      score: clampScore(score),
      pain_vs_soreness: pain,
    });
  }

  const needs = Array.isArray(o.needs_clarification)
    ? o.needs_clarification.filter((x): x is string => typeof x === 'string')
    : [];

  if (!entries.length) return null;
  return { entries, needs_clarification: needs };
}

export function parseInjuryUpdatePayload(raw: unknown): InjuryUpdatePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const bodyArea =
    typeof o.body_area === 'string' ? spacesToUnderscore(o.body_area.trim().toLowerCase()) : '';
  const status = o.status;
  const description = typeof o.description === 'string' ? o.description.trim().slice(0, 500) : '';
  if (!bodyArea || !INJURY_STATUSES.has(status as InjuryStatus) || !description) return null;
  return {
    body_area: bodyArea,
    status: status as InjuryStatus,
    description,
  };
}

function parseWorkoutSet(raw: unknown): WorkoutSetPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  return {
    reps: s.reps == null ? null : Number(s.reps),
    load_kg: s.load_kg == null ? null : Number(s.load_kg),
    rpe: s.rpe == null ? null : Number(s.rpe),
    is_warmup: Boolean(s.is_warmup),
    is_failure: Boolean(s.is_failure),
    is_drop_set: Boolean(s.is_drop_set),
    side:
      s.side === 'left' || s.side === 'right' || s.side === 'both' ? s.side : null,
  };
}

export function parseWorkoutLogPayload(raw: unknown): WorkoutLogPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.exercises) || !o.exercises.length) return null;

  const exercises: WorkoutExercisePayload[] = [];
  for (const item of o.exercises) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const name = typeof e.name === 'string' ? e.name.trim() : '';
    if (!name) continue;
    const setsRaw = Array.isArray(e.sets) ? e.sets : [];
    const sets = setsRaw.map(parseWorkoutSet).filter((s): s is WorkoutSetPayload => s != null);
    if (!sets.length) continue;
    exercises.push({
      name,
      canonical_id: typeof e.canonical_id === 'string' ? e.canonical_id : null,
      muscle_groups: Array.isArray(e.muscle_groups)
        ? e.muscle_groups.filter((m): m is string => typeof m === 'string')
        : [],
      sets,
      notes: typeof e.notes === 'string' ? e.notes : null,
    });
  }

  if (!exercises.length) return null;

  const workoutTypeRaw = o.workout_type;
  const workout_type =
    typeof workoutTypeRaw === 'string' && WORKOUT_TYPES.has(workoutTypeRaw as NonNullable<WorkoutLogPayload['workout_type']>)
      ? (workoutTypeRaw as NonNullable<WorkoutLogPayload['workout_type']>)
      : null;

  const durationRaw = o.duration_min;
  const duration_min =
    durationRaw == null ? null : Number.isFinite(Number(durationRaw)) ? Math.round(Number(durationRaw)) : null;

  return {
    exercises,
    workout_type,
    tags: Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === 'string') : [],
    needs_clarification: Array.isArray(o.needs_clarification)
      ? o.needs_clarification.filter((x): x is string => typeof x === 'string')
      : [],
    duration_min,
    raw_summary: typeof o.raw_summary === 'string' ? o.raw_summary.trim() : null,
  };
}

export interface ManualBurnPayload {
  calories_kcal: number;
  activity_label: string;
  duration_min: number | null;
}

/** Chat action `log_manual_burn` — estimated activity calories without WHOOP/Strava. */
export function parseManualBurnPayload(raw: unknown): ManualBurnPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const calories = Number(o.calories_kcal);
  const label = typeof o.activity_label === 'string' ? o.activity_label.trim().slice(0, 120) : '';
  if (!Number.isFinite(calories) || calories <= 0 || calories > 2500 || !label) return null;
  const durationRaw = o.duration_min;
  const duration_min =
    durationRaw == null ? null : Number.isFinite(Number(durationRaw)) ? Math.round(Number(durationRaw)) : null;
  return {
    calories_kcal: Math.round(calories),
    activity_label: label,
    duration_min,
  };
}

/** Fallback when action LLM forgets structured burn but user clearly asked to add activity calories. */
export function tryParseManualBurnFromMessage(text: string): ManualBurnPayload | null {
  const lower = text.toLowerCase();
  if (
    /\b(left|remaining)\b/.test(lower) &&
    /\b(kcal|cal|calories)\b/.test(lower)
  ) {
    return null;
  }
  if (/\b(dessert|skip it|my cut|how do i not blow)\b/.test(lower) && !/\b(burn|burned|burnt)\b/.test(lower)) {
    return null;
  }
  const burnIntent =
    /\b(burn|burned|burnt)\b/.test(lower) ||
    /\badd\b.*\b(cal|kcal|calories)\b/.test(lower) ||
    (/\b(at least|about|~)\s*\d+/.test(lower) && /\b(burn|burned|training|gym|lifting|activity)\b/.test(lower));
  if (!burnIntent) return null;
  if (/\b(ate|eaten|food|protein|carbs|fat|macro|diary|meal|lunch|dinner|breakfast)\b/.test(lower) && !/\b(burn|burned)\b/.test(lower)) {
    return null;
  }

  const calMatch =
    text.match(/(\d+)\s*(?:kcal|calories?)\b/i) ??
    text.match(/\b(?:at least|least|about|~)\s*(\d+)\b/i) ??
    text.match(/\badd\b[^0-9]*(\d+)\b/i);
  if (!calMatch) return null;
  const calories_kcal = Number(calMatch[1]);
  if (!Number.isFinite(calories_kcal) || calories_kcal <= 0 || calories_kcal > 2500) return null;

  let activity_label = 'Activity';
  if (/\b(strength|lifting|lift|weights|gym|resistance)\b/.test(lower)) activity_label = 'Strength training';
  else if (/\b(run|running|jog)\b/.test(lower)) activity_label = 'Run';
  else if (/\b(walk|walking)\b/.test(lower)) activity_label = 'Walk';
  else if (/\b(cardio|bike|cycling|cycle)\b/.test(lower)) activity_label = 'Cardio';

  return { calories_kcal, activity_label, duration_min: null };
}

/** Map structured workout payload → WorkoutParseResult shape used by ledger. */
export function workoutPayloadToParseResult(payload: WorkoutLogPayload) {
  return {
    exercises: payload.exercises.map((e) => ({
      name: e.name,
      canonicalId: e.canonical_id ?? undefined,
      muscleGroups: e.muscle_groups,
      sets: e.sets.map((s) => ({
        reps: s.reps ?? undefined,
        loadKg: s.load_kg ?? undefined,
        rpe: s.rpe ?? undefined,
        isWarmup: s.is_warmup,
        isFailure: s.is_failure,
        isDropSet: s.is_drop_set,
        side: s.side ?? undefined,
      })),
      notes: e.notes ?? undefined,
    })),
    workoutType: payload.workout_type ?? 'lift',
    tags: payload.tags,
    needsClarification: payload.needs_clarification,
  };
}

export type { MealType };
