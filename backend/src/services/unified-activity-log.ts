import type { MealType } from '@ai-fitness-os/shared';
import { query } from '../db/client';
import {
  logMealFromText,
  logWorkoutFromText,
  logSoreness,
  logSorenessFromText,
} from './ledger';
import { recordLogTurnMemory } from './coach-memory';
import type { StravaSessionLink, WhoopWorkoutLink } from './activity-wearable-sync';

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
}

function mealSource(channel: LogChannel): 'chat' | 'manual' {
  return channel === 'chat' ? 'chat' : 'manual';
}

export function formatFoodLogMessage(totals: {
  caloriesBest: number;
  proteinBest: number;
  confidence: number;
}): string {
  return `Logged meal: ~${Math.round(totals.caloriesBest)} kcal, ${totals.proteinBest}g protein (${Math.round(totals.confidence * 100)}% confidence)`;
}

export function formatWorkoutLogMessage(
  session: { fatigueScore: number; totalVolumeKg: number; workoutType?: string },
  whoopLink?: WhoopWorkoutLink | null,
  stravaLink?: StravaSessionLink | null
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
  return msg;
}

export function formatSorenessLogMessage(
  entries: Array<{ muscleGroup: string; score: number; painVsSoreness?: 'sore' | 'pain' }>
): string {
  const summary = entries
    .map(
      (e) =>
        `${e.muscleGroup.replace(/_/g, ' ')} ${e.score}/10${e.painVsSoreness === 'pain' ? ' (pain)' : ''}`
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
  const message = formatFoodLogMessage(result.totals);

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

/** Log workout to ledger + coach chat history + rolling memory (tabs or chat). */
export async function logWorkoutWithCoachSync(
  userId: string,
  text: string,
  options?: { channel?: LogChannel }
) {
  const channel = options?.channel ?? 'form';
  const result = await logWorkoutFromText(userId, text, mealSource(channel));
  const message = formatWorkoutLogMessage(result.session, result.whoopLink, result.stravaLink);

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

  return { ...result, message };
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
      .map((e) => `${e.muscleGroup.replace(/_/g, ' ')} ${e.score}/10`)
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
