import type { WorkoutParseResult, WorkoutParseExercise } from '@ai-fitness-os/shared';
import { WORKOUT_PARSER_SCHEMA, parseWorkoutLogPayload, workoutPayloadToParseResult } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { computeFatigueScore, muscleVolumeMap, workoutVolume } from './calculations';
import { WORKOUT_PARSER_SYSTEM_PROMPT } from '../prompts/workout-parser';
import {
  extractCatalogHints,
  getExerciseCatalogPromptSection,
  loadExerciseLibraryMap,
  validateExerciseCanonicalIds,
  type ExerciseRecord,
} from './exercise-library';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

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
  durationMin: number | null;
  rawSummary: string | null;
}

export type WorkoutPrepareResult =
  | { ok: true; session: ParsedWorkoutSession }
  | { ok: false; session: ParsedWorkoutSession; needsClarification: string[] };

function mapLlmWorkoutJson(parsed: Record<string, unknown>): WorkoutParseResult {
  return {
    exercises: (parsed.exercises as Array<Record<string, unknown>>).map((e) => ({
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
    workoutType: (parsed.workout_type as WorkoutParseResult['workoutType']) ?? 'lift',
    tags: (parsed.tags as string[]) ?? [],
    needsClarification: (parsed.needs_clarification as string[]) ?? [],
  };
}

function resolveExerciseFromLibrary(
  ex: WorkoutParseExercise,
  library: Map<string, ExerciseRecord> | null
): {
  canonicalId: string;
  muscleGroups: string[];
  fatigueWeight: number;
} {
  const llmId = ex.canonicalId?.trim();
  if (llmId && library?.has(llmId)) {
    const rec = library.get(llmId)!;
    return {
      canonicalId: llmId,
      muscleGroups: ex.muscleGroups?.length ? ex.muscleGroups : rec.muscleGroups,
      fatigueWeight: rec.fatigueWeight,
    };
  }

  if (llmId) {
    return {
      canonicalId: llmId,
      muscleGroups: ex.muscleGroups?.length ? ex.muscleGroups : [],
      fatigueWeight: 1.5,
    };
  }

  return {
    canonicalId: '',
    muscleGroups: ex.muscleGroups?.length ? ex.muscleGroups : [],
    fatigueWeight: 1.5,
  };
}

export function enrichWorkoutSession(
  parsed: WorkoutParseResult,
  library: Map<string, ExerciseRecord> | null = null
): ParsedWorkoutSession {
  const exercises = parsed.exercises.map((ex) => {
    const resolved = resolveExerciseFromLibrary(ex, library);
    return {
      ...ex,
      canonicalId: resolved.canonicalId,
      muscleGroups: resolved.muscleGroups,
      fatigueWeight: resolved.fatigueWeight,
    };
  });

  const allSets = exercises.flatMap((e) =>
    e.sets.filter((s) => !s.isWarmup).map((s) => ({ reps: s.reps ?? 0, load_kg: s.loadKg ?? 0 }))
  );

  const rpeValues = exercises.flatMap((e) => e.sets.map((s) => s.rpe).filter((r): r is number => r != null));
  const tags = [...(parsed.tags ?? [])];

  const muscleGroups = muscleVolumeMap(
    exercises.map((e) => ({
      muscleGroups: e.muscleGroups ?? [],
      sets: e.sets.map((s) => ({ reps: s.reps ?? 0 })),
    }))
  );

  if ((muscleGroups.quads ?? 0) + (muscleGroups.glutes ?? 0) >= 12) {
    tags.push('high_leg_volume');
  }

  const needsClarification = [...(parsed.needsClarification ?? [])];
  if (library) {
    needsClarification.push(
      ...validateExerciseCanonicalIds(
        exercises.map((e) => ({ name: e.name, canonicalId: e.canonicalId || null })),
        library
      )
    );
  }

  return {
    exercises,
    workoutType: parsed.workoutType ?? 'lift',
    tags: [...new Set(tags)],
    totalVolumeKg: workoutVolume(allSets),
    fatigueScore: computeFatigueScore(
      exercises.map((e) => ({
        muscleGroups: e.muscleGroups ?? [],
        sets: e.sets.map((s) => ({ reps: s.reps ?? 0, rpe: s.rpe })),
        fatigueWeight: e.fatigueWeight,
      }))
    ),
    muscleGroups,
    rpeSessionAvg: rpeValues.length
      ? Math.round((rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10) / 10
      : null,
    needsClarification: [...new Set(needsClarification.filter(Boolean))],
    durationMin: null,
    rawSummary: null,
  };
}

export async function buildEnrichedWorkoutSession(
  parsed: WorkoutParseResult,
  userId?: string
): Promise<ParsedWorkoutSession> {
  const library = await loadExerciseLibraryMap(userId);
  return enrichWorkoutSession(parsed, library);
}

export async function prepareWorkoutSession(
  parsed: WorkoutParseResult,
  userId?: string
): Promise<WorkoutPrepareResult> {
  const session = await buildEnrichedWorkoutSession(parsed, userId);
  if (session.needsClarification.length > 0 || session.exercises.some((e) => !e.canonicalId)) {
    return { ok: false, session, needsClarification: session.needsClarification };
  }
  if (!session.exercises.length) {
    return {
      ok: false,
      session,
      needsClarification: ['Which exercises and sets should I log?'],
    };
  }
  return { ok: true, session };
}

/** Shape validation for chat-agent `log_workout`. */
export async function parseWorkoutStructured(
  raw: unknown,
  userId?: string
): Promise<WorkoutPrepareResult | null> {
  const payload = parseWorkoutLogPayload(raw);
  if (!payload) return null;
  const parsed = workoutPayloadToParseResult(payload);
  const prepared = await prepareWorkoutSession(parsed, userId);
  const session: ParsedWorkoutSession = {
    ...prepared.session,
    durationMin: payload.duration_min,
    rawSummary: payload.raw_summary,
  };
  if (prepared.ok) return { ok: true, session };
  return { ok: false, session, needsClarification: prepared.needsClarification };
}

/** LLM workout parse for form / voice text input. */
export async function parseWorkoutText(text: string, userId?: string): Promise<WorkoutParseResult> {
  if (!isLlmConfigured()) {
    throw new Error('OpenAI API key required for workout logging');
  }

  const catalog = await getExerciseCatalogPromptSection({
    hints: extractCatalogHints(text),
    userId,
    limit: 50,
  });

  try {
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: `${WORKOUT_PARSER_SYSTEM_PROMPT}\n\n${catalog}` },
        { role: 'user', content: text },
      ],
      response_format: jsonSchemaResponseFormat(WORKOUT_PARSER_SCHEMA, 'workout-parser'),
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty workout parse response');

    return mapLlmWorkoutJson(JSON.parse(content));
  } catch (err) {
    logLlmError('workout-parser', err);
    throw err instanceof Error ? err : new Error('Workout parse failed');
  }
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

export function formatProgressionNote(
  workoutType: string,
  progression: { direction: string; volumeDeltaPct: number | null }
): string | null {
  if (progression.volumeDeltaPct == null) return null;
  const sign = progression.volumeDeltaPct > 0 ? '+' : '';
  if (progression.direction === 'progression') {
    return `Strength progression: ${workoutType} volume ${sign}${progression.volumeDeltaPct}% vs last session.`;
  }
  if (progression.direction === 'regression') {
    return `Volume down ${progression.volumeDeltaPct}% on ${workoutType} vs last session (check recovery or deload).`;
  }
  return `${workoutType} volume held steady (${sign}${progression.volumeDeltaPct}%) vs last session.`;
}

export interface ExerciseProgression {
  name: string;
  volumeKg: number;
  previousVolumeKg: number | null;
  volumeDeltaPct: number | null;
}

function exerciseVolumeKg(exercise: ParsedWorkoutSession['exercises'][number]): number {
  return exercise.sets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.loadKg ?? 0), 0);
}

export function compareExerciseProgression(
  current: ParsedWorkoutSession,
  previous: ParsedWorkoutSession | null
): ExerciseProgression[] {
  if (!previous?.exercises.length || !current.exercises.length) return [];

  const prevByKey = new Map<string, ParsedWorkoutSession['exercises'][number]>();
  for (const ex of previous.exercises) {
    const key = ex.canonicalId || ex.name.toLowerCase();
    prevByKey.set(key, ex);
  }

  const rows: ExerciseProgression[] = [];
  for (const ex of current.exercises) {
    const key = ex.canonicalId || ex.name.toLowerCase();
    const prev = prevByKey.get(key);
    const volumeKg = Math.round(exerciseVolumeKg(ex));
    const previousVolumeKg = prev ? Math.round(exerciseVolumeKg(prev)) : null;
    let volumeDeltaPct: number | null = null;
    if (previousVolumeKg != null && previousVolumeKg > 0) {
      volumeDeltaPct = Math.round(((volumeKg - previousVolumeKg) / previousVolumeKg) * 100);
    }
    if (volumeKg <= 0) continue;
    rows.push({
      name: ex.name,
      volumeKg,
      previousVolumeKg,
      volumeDeltaPct,
    });
  }

  return rows
    .filter((r) => r.volumeDeltaPct != null && Math.abs(r.volumeDeltaPct) >= 5)
    .sort((a, b) => Math.abs((b.volumeDeltaPct ?? 0)) - Math.abs((a.volumeDeltaPct ?? 0)))
    .slice(0, 3);
}

export function formatExerciseProgressionNotes(rows: ExerciseProgression[]): string[] {
  return rows.map((r) => {
    const sign = (r.volumeDeltaPct ?? 0) > 0 ? '+' : '';
    return `${r.name}: ${sign}${r.volumeDeltaPct}% volume vs last session`;
  });
}
