import type { LogMealPayload, MealType } from '@ai-fitness-os/shared';
import { underscoreToSpace } from '@ai-fitness-os/shared';
import { query } from '../db/client';
import {
  logMealFromText,
  logWorkoutFromText,
  logSoreness,
  logSorenessFromText,
  getTodayState,
} from './ledger';
import { logMealFromStructuredPayload } from './food-diary-execute';
import { recordLogTurnMemory } from './coach-memory';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { resolveAthleteLocalDate } from '../utils/athlete-date';
import { buildDailyRecommendation } from './recommendation-engine';
import { buildRecommendationInputFromState } from './wearable-coaching';
import type { ExerciseProgression } from './workout-parser';
import { formatExerciseProgressionNotes } from './workout-parser';
import type { StravaSessionLink, WhoopWorkoutLink } from './activity-wearable-sync';
import { formatWorkoutClarificationMessage } from './exercise-library';

export type LogChannel = 'chat' | 'form';
export type LogIntentType = 'food_log' | 'workout_log' | 'soreness_log';

export interface CoachLogMetadata {
  intent: { type: LogIntentType };
  channel: LogChannel;
  [key: string]: unknown;
}

async function recordLogInCoachContext(
  userId: string,
  userText: string,
  assistantText: string,
  metadata: CoachLogMetadata,
  opts: { includeUserMessage?: boolean }
): Promise<void> {
  if (opts.includeUserMessage !== false) {
    await query('INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)', [
      userId,
      'user',
      userText,
    ]);
  }

  await query(
    'INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, $2, $3, $4)',
    [userId, 'assistant', assistantText, JSON.stringify(metadata)]
  );

  await recordLogTurnMemory(userId, userText, assistantText);
  invalidateTodayBriefCache(userId);
}

function mealSource(channel: LogChannel): 'chat' | 'manual' {
  return channel === 'chat' ? 'chat' : 'manual';
}

export interface FoodLogTotals {
  caloriesBest: number;
  caloriesMin?: number;
  caloriesMax?: number;
  proteinBest: number;
  fatBest?: number;
  carbsBest?: number;
  fiberBest?: number | null;
  confidence: number;
  assumptions?: string[];
}

export function formatFoodLogMessage(
  totals: FoodLogTotals,
  opts?: {
    needsClarification?: string[];
  }
): string {
  const confPct = Math.round(totals.confidence * 100);
  const cal = Math.round(totals.caloriesBest);
  const hasRange =
    totals.caloriesMin != null &&
    totals.caloriesMax != null &&
    totals.caloriesMax - totals.caloriesMin > 30;
  const calLine = hasRange
    ? `**~${cal} kcal** (range ${Math.round(totals.caloriesMin!)}–${Math.round(totals.caloriesMax!)})`
    : `**~${cal} kcal**`;

  const macroParts = [`Protein **~${totals.proteinBest}g**`];
  if (totals.carbsBest != null) macroParts.push(`Carbs **~${Math.round(totals.carbsBest)}g**`);
  if (totals.fatBest != null) macroParts.push(`Fat **~${Math.round(totals.fatBest)}g**`);

  const lines = [
    `Logged to your diary - ${calLine} · ${macroParts.join(' · ')} (${confPct}% confidence)`,
  ];

  if (totals.assumptions?.length) {
    lines.push('', totals.assumptions.map((a) => `• ${a}`).join('\n'));
  }

  if (opts?.needsClarification?.length) {
    lines.push('', `Still unclear: ${opts.needsClarification.join('; ')}`);
  }

  return lines.join('\n');
}

export async function formatFoodLogMessageWithRemaining(
  userId: string,
  totals: FoodLogTotals,
  opts?: {
    needsClarification?: string[];
  }
): Promise<string> {
  const base = formatFoodLogMessage(totals, opts);

  try {
    const date = await resolveAthleteLocalDate(userId);
    const state = await getTodayState(userId, date);
    const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] as string[] };
    const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
    const rec = buildDailyRecommendation(recInput);
    return `${base}\n\n${rec.nutrition.caloriesRemaining} kcal and ${rec.nutrition.proteinRemaining}g protein left today.`;
  } catch {
    return base;
  }
}

export function formatWorkoutLogMessage(
  session: { fatigueScore: number; totalVolumeKg: number; workoutType?: string },
  whoopLink?: WhoopWorkoutLink | null,
  stravaLink?: StravaSessionLink | null,
  progression?: { direction: string; volumeDeltaPct: number | null } | null,
  exerciseProgression?: ExerciseProgression[] | null
): string {
  const isCardio =
    session.workoutType === 'cardio' ||
    session.workoutType === 'sport' ||
    session.workoutType === 'walk';
  let msg = isCardio
    ? `Logged ${session.workoutType ?? 'activity'}. Fatigue ${session.fatigueScore}/10.`
    : `Logged workout. Fatigue ${session.fatigueScore}/10, volume ${Math.round(session.totalVolumeKg)} kg.`;
  if (whoopLink?.strain != null) {
    msg += ` Linked WHOOP session (strain ${whoopLink.strain.toFixed(1)}`;
    if (whoopLink.avgHr != null) msg += `, avg ${Math.round(whoopLink.avgHr)} bpm`;
    msg += ').';
  }
  if (stravaLink) {
    msg += ` Matched Strava`;
    if (stravaLink.distanceKm != null) msg += ` (${stravaLink.distanceKm} km`;
    if (stravaLink.durationMin > 0) {
      msg += stravaLink.distanceKm != null ? `, ${stravaLink.durationMin} min` : ` (${stravaLink.durationMin} min`;
    }
    if (stravaLink.distanceKm != null || stravaLink.durationMin > 0) msg += ')';
    msg += '.';
  }
  if (progression?.volumeDeltaPct != null) {
    const sign = progression.volumeDeltaPct > 0 ? '+' : '';
    msg += ` Volume ${sign}${progression.volumeDeltaPct}% vs last ${session.workoutType ?? 'session'}.`;
  }
  const exerciseNotes = exerciseProgression?.length ? formatExerciseProgressionNotes(exerciseProgression) : [];
  if (exerciseNotes.length) {
    msg += ` ${exerciseNotes.join('; ')}.`;
  }
  return msg;
}

export function formatSorenessLogMessage(
  entries: Array<{ muscleGroup: string; score: number; painVsSoreness?: 'sore' | 'pain' }>
): string {
  const summary = entries
    .map(
      (e) =>
        `${underscoreToSpace(e.muscleGroup)} ${e.score}/10${e.painVsSoreness === 'pain' ? ' (pain)' : ''}`
    )
    .join(', ');
  return `Logged soreness: ${summary}.`;
}

/** Log food to ledger + coach chat history + rolling memory (tabs or chat). */
export async function logFoodWithCoachSync(
  userId: string,
  text: string,
  options?: { mealType?: MealType; channel?: LogChannel }
) {
  const channel = options?.channel ?? 'form';
  const result = await logMealFromText(userId, text, options?.mealType, mealSource(channel));
  const messageOpts = {
    needsClarification: result.needsClarification,
  };
  const message =
    channel === 'chat'
      ? await formatFoodLogMessageWithRemaining(userId, result.totals, messageOpts)
      : formatFoodLogMessage(result.totals, messageOpts);

  await recordLogInCoachContext(
    userId,
    text,
    message,
    {
      intent: { type: 'food_log' },
      channel,
      mealId: result.mealId,
      totals: result.totals,
    },
    { includeUserMessage: channel === 'form' }
  );

  return { ...result, message };
}

/** Log structured meal payload (LLM/API format) - same DB path as chat log_meal. */
export async function logStructuredFoodWithCoachSync(
  userId: string,
  meal: LogMealPayload,
  options?: { mealType?: MealType; channel?: LogChannel }
) {
  const channel = options?.channel ?? 'form';
  const date = await resolveAthleteLocalDate(userId);
  const result = await logMealFromStructuredPayload(
    userId,
    date,
    meal,
    mealSource(channel),
    options?.mealType
  );
  const message =
    channel === 'chat'
      ? await formatFoodLogMessageWithRemaining(userId, result.totals)
      : formatFoodLogMessage(result.totals);

  await recordLogInCoachContext(
    userId,
    meal.description,
    message,
    {
      intent: { type: 'food_log' },
      channel,
      mealId: result.mealId,
      totals: result.totals,
      structuredMeal: meal,
    },
    { includeUserMessage: channel === 'form' }
  );

  return { ...result, message };
}

/** Log workout to ledger + coach chat history + rolling memory (tabs or chat). */
export async function logWorkoutWithCoachSync(
  userId: string,
  text: string,
  options?: { channel?: LogChannel }
) {
  const channel = options?.channel ?? 'form';
  const result = await logWorkoutFromText(userId, text, mealSource(channel));

  if (!result.ok) {
    const message = formatWorkoutClarificationMessage(result.needsClarification);
    return { ...result, message, logged: false as const };
  }

  const message = formatWorkoutLogMessage(
    result.session,
    result.whoopLink,
    result.stravaLink,
    result.progression,
    result.exerciseProgression
  );

  await recordLogInCoachContext(
    userId,
    text,
    message,
    {
      intent: { type: 'workout_log' },
      channel,
      workoutId: result.workoutId,
      session: result.session,
      whoopLink: result.whoopLink,
      stravaLink: result.stravaLink,
    },
    { includeUserMessage: channel === 'form' }
  );

  return { ...result, message, logged: true as const };
}

/** Log soreness from free text (chat). */
export async function logSorenessTextWithCoachSync(
  userId: string,
  text: string,
  options?: { channel?: LogChannel }
) {
  const channel = options?.channel ?? 'chat';
  const result = await logSorenessFromText(userId, text);

  if (result.entries.length === 0) {
    const message =
      result.needsClarification[0] ??
      'Tell me which muscles are sore and a score out of 10, e.g. "quads 7, adductors 5".';
    return { ...result, message, logged: false as const };
  }

  const message = formatSorenessLogMessage(result.entries);
  await recordLogInCoachContext(
    userId,
    text,
    message,
    {
      intent: { type: 'soreness_log' },
      channel,
      soreness: result.entries,
    },
    { includeUserMessage: channel === 'form' }
  );

  return { ...result, message, logged: true as const };
}

/** Log structured soreness entries (form API). */
export async function logSorenessEntriesWithCoachSync(
  userId: string,
  entries: Array<{ muscleGroup: string; score: number; painVsSoreness?: 'sore' | 'pain' }>,
  options?: { channel?: LogChannel; userText?: string }
) {
  const channel = options?.channel ?? 'form';
  await logSoreness(userId, entries);

  const userText =
    options?.userText ??
    entries
      .map((e) => `${underscoreToSpace(e.muscleGroup)} ${e.score}/10`)
      .join(', ');
  const message = formatSorenessLogMessage(entries);

  await recordLogInCoachContext(
    userId,
    userText,
    message,
    {
      intent: { type: 'soreness_log' },
      channel,
      soreness: entries,
    },
    { includeUserMessage: channel === 'form' }
  );

  return { ok: true as const, message, entries };
}
