import type { WorkoutParseResult, WorkoutParseExercise } from '@ai-fitness-os/shared';
import { WORKOUT_PARSER_SCHEMA, EXERCISE_CANONICAL } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { computeFatigueScore, muscleVolumeMap, workoutVolume } from './calculations';
import { WORKOUT_PARSER_SYSTEM_PROMPT } from '../prompts/workout-parser';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface ParsedWorkoutSession {
  exercises: Array<WorkoutParseExercise & { canonicalId: string; fatigueWeight: number }>;
  workoutType: 'lift' | 'cardio' | 'sport' | 'walk';
  tags: string[];
  totalVolumeKg: number;
  fatigueScore: number;
  muscleGroups: Record<string, number>;
  rpeSessionAvg: number | null;
  needsClarification: string[];
}

export async function parseWorkoutText(text: string): Promise<WorkoutParseResult> {
  if (!process.env.OPENAI_API_KEY) {
    return parseWorkoutFallback(text);
  }

  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: WORKOUT_PARSER_SYSTEM_PROMPT },
      { role: 'user', content: text },
    ],
    response_format: { type: 'json_schema', json_schema: WORKOUT_PARSER_SCHEMA },
  });

  const content = response.choices[0]?.message?.content;
  if (!content) return parseWorkoutFallback(text);

  const parsed = JSON.parse(content);
  return {
    exercises: parsed.exercises.map((e: Record<string, unknown>) => ({
      name: e.name as string,
      canonicalId: e.canonical_id as string | undefined,
      muscleGroups: e.muscle_groups as string[],
      sets: (e.sets as Array<Record<string, unknown>>).map((s) => ({
        reps: s.reps as number | undefined,
        loadKg: s.load_kg as number | undefined,
        rpe: s.rpe as number | undefined,
        isWarmup: s.is_warmup as boolean,
        isFailure: s.is_failure as boolean,
        isDropSet: s.is_drop_set as boolean,
        side: s.side as 'left' | 'right' | 'both' | undefined,
      })),
      notes: e.notes as string | undefined,
    })),
    workoutType: parsed.workout_type ?? 'lift',
    tags: parsed.tags ?? [],
    needsClarification: parsed.needs_clarification ?? [],
  };
}

function parseWorkoutFallback(text: string): WorkoutParseResult {
  const lower = text.toLowerCase();
  const exercises: WorkoutParseExercise[] = [];

  const squatMatch = lower.match(/squat[s]?\s*(\d+)\s*[x×]\s*(\d+)\s*(?:at\s*)?(\d+\.?\d*)\s*kg/i);
  if (squatMatch) {
    const sets = parseInt(squatMatch[1], 10);
    const reps = parseInt(squatMatch[2], 10);
    const load = parseFloat(squatMatch[3]);
    exercises.push({
      name: 'squat',
      muscleGroups: ['quads', 'glutes'],
      sets: Array.from({ length: sets }, () => ({ reps, loadKg: load, rpe: 8 })),
    });
  }

  const legPressMatch = lower.match(/leg press\s*(\d+)\s*[x×]\s*(\d+)/i);
  if (legPressMatch) {
    exercises.push({
      name: 'leg press',
      muscleGroups: ['quads', 'glutes'],
      sets: Array.from({ length: parseInt(legPressMatch[1], 10) }, () => ({
        reps: parseInt(legPressMatch[2], 10),
      })),
    });
  }

  if (exercises.length === 0) {
    exercises.push({
      name: 'general workout',
      muscleGroups: ['full_body'],
      sets: [{ reps: 10 }],
    });
  }

  const tags: string[] = [];
  if (lower.includes('leg')) tags.push('high_leg_volume', 'quad_dominant');

  return {
    exercises,
    workoutType: 'lift',
    tags,
    needsClarification: [],
  };
}

export function enrichWorkoutSession(parsed: WorkoutParseResult): ParsedWorkoutSession {
  const exercises = parsed.exercises.map((ex) => {
    const canonical = matchExercise(ex.name);
    return {
      ...ex,
      canonicalId: canonical.id,
      muscleGroups: ex.muscleGroups?.length ? ex.muscleGroups : canonical.muscles,
      fatigueWeight: canonical.fatigueWeight,
    };
  });

  const allSets = exercises.flatMap((e) =>
    e.sets.filter((s) => !s.isWarmup).map((s) => ({ reps: s.reps ?? 0, load_kg: s.loadKg ?? 0 }))
  );

  const rpeValues = exercises.flatMap((e) => e.sets.map((s) => s.rpe).filter((r): r is number => r != null));
  const tags = [...(parsed.tags ?? [])];

  const muscleGroups = muscleVolumeMap(
    exercises.map((e) => ({ muscleGroups: e.muscleGroups ?? [], sets: e.sets }))
  );

  if ((muscleGroups.quads ?? 0) + (muscleGroups.glutes ?? 0) >= 12) {
    tags.push('high_leg_volume');
  }

  return {
    exercises,
    workoutType: parsed.workoutType ?? 'lift',
    tags: [...new Set(tags)],
    totalVolumeKg: workoutVolume(allSets),
    fatigueScore: computeFatigueScore(
      exercises.map((e) => ({
        muscleGroups: e.muscleGroups ?? [],
        sets: e.sets,
        fatigueWeight: e.fatigueWeight,
      }))
    ),
    muscleGroups,
    rpeSessionAvg: rpeValues.length
      ? Math.round((rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10) / 10
      : null,
    needsClarification: parsed.needsClarification,
  };
}

function matchExercise(name: string): { id: string; muscles: string[]; fatigueWeight: number } {
  const lower = name.toLowerCase();
  for (const [key, val] of Object.entries(EXERCISE_CANONICAL)) {
    if (lower.includes(key)) return val;
  }
  return { id: lower.replace(/\s+/g, '_'), muscles: ['full_body'], fatigueWeight: 1.5 };
}

export function compareProgression(
  current: ParsedWorkoutSession,
  previous: ParsedWorkoutSession | null
): { direction: 'progression' | 'maintain' | 'regression'; volumeDeltaPct: number | null } {
  if (!previous) return { direction: 'maintain', volumeDeltaPct: null };
  const prevVol = previous.totalVolumeKg;
  if (prevVol === 0) return { direction: 'maintain', volumeDeltaPct: null };
  const delta = Math.round(((current.totalVolumeKg - prevVol) / prevVol) * 100);
  const direction = delta > 5 ? 'progression' : delta < -5 ? 'regression' : 'maintain';
  return { direction, volumeDeltaPct: delta };
}
