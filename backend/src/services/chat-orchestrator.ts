/**
 * Unified chat — one LLM turn with full athlete context.
 * Replaces intent-router + split coach/open_chat/food_log paths.
 */

import { CHAT_AGENT_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { CHAT_AGENT_SYSTEM_PROMPT } from '../prompts';
import {
  buildAthleteContext,
  formatAthleteContextForChat,
} from './athlete-context';
import { buildCoachApiMessages } from './coach-messages';
import {
  applyMemoryUpdates,
  formatMemoryForLlm,
  loadCoachMemory,
  recordLogTurnMemory,
  type MemoryUpdate,
} from './coach-memory';
import { getCoachChatContextConfig, buildCoachChatContextForLlm } from './coach-chat-context';
import { getRecentDecisions, formatRecentDecisionsForLlm } from './coach-decision-history';
import { getTodayState, logMealFromText, logWorkoutFromText, logSorenessFromText, logSoreness } from './ledger';
import { queryOne } from '../db/client';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { getChatHistory } from './ui-context';
import {
  formatFoodLogMessageWithRemaining,
  formatWorkoutLogMessage,
  formatSorenessLogMessage,
} from './unified-activity-log';
import { classifyIntent } from './context-packet';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface UnifiedChatResult {
  response: string;
  metadata: Record<string, unknown>;
}

function mapMemoryUpdates(raw: unknown): MemoryUpdate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .map((u) => ({
      store: u.store as MemoryUpdate['store'],
      action: u.action as MemoryUpdate['action'],
      key: (u.key as string | null) ?? null,
      value: String(u.value ?? ''),
    }))
    .filter((u) => u.store && u.action);
}

async function loadChatContext(userId: string, date: string, message: string) {
  const [state, goal, coachMemory, chatHistory, recentDecisions] = await Promise.all([
    getTodayState(userId, date),
    queryOne<{ phase_type: string; primary_goal_notes: string }>(
      'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    loadCoachMemory(userId),
    getChatHistory(userId, getCoachChatContextConfig().fetchLimit),
    getRecentDecisions(userId),
  ]);

  const athleteCtx = await buildAthleteContext(userId, date, {
    userQuery: message,
    requestType: 'chat',
    memoryContext: formatMemoryForLlm(coachMemory),
    recentChat: buildCoachChatContextForLlm(chatHistory),
    recentDecisions: formatRecentDecisionsForLlm(recentDecisions) ?? undefined,
    foodConfidenceToday: state.meals.length
      ? state.meals.reduce((s, m) => s + Number(m.confidence || 0.7), 0) / state.meals.length
      : 0.8,
    sorenessConfidence: Object.keys(state.soreness).length > 0 ? 0.95 : 0.6,
    profile: {
      phase: (goal?.phase_type as 'recomp') ?? 'recomp',
      goalNotes: goal?.primary_goal_notes ?? 'Body recomposition',
      constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
    },
    preloadedState: state,
  });

  return { athleteCtx, chatHistory, state, dailyLogId: state.dailyLog?.id };
}

/** Legacy rules-only path when API key missing. */
async function processChatFallback(
  userId: string,
  message: string
): Promise<UnifiedChatResult> {
  const intent = classifyIntent(message);
  if (intent.type === 'food_log') {
    const result = await logMealFromText(userId, message, undefined, 'chat');
    const response = await formatFoodLogMessageWithRemaining(userId, result.totals, {
      resolved: result.resolved,
      needsClarification: result.parsed.needsClarification,
    });
    invalidateTodayBriefCache(userId);
    return {
      response,
      metadata: { mode: 'fallback', intent, mealId: result.mealId, totals: result.totals },
    };
  }
  if (intent.type === 'workout_log') {
    const result = await logWorkoutFromText(userId, message, 'chat');
    invalidateTodayBriefCache(userId);
    return {
      response: formatWorkoutLogMessage(
        result.session,
        result.whoopLink,
        result.stravaLink,
        result.progression,
        result.exerciseProgression
      ),
      metadata: { mode: 'fallback', intent, workoutId: result.workoutId },
    };
  }
  return {
    response:
      "I'm your coach, but I need the OpenAI API connected for real conversation. Add OPENAI_API_KEY to backend/.env and restart — then I'll have your WHOOP, Strava, and food diary in context every turn.\n\nI can still log obvious meals/workouts via rules if you phrase them clearly (e.g. lunch: 2 roti, dal).",
    metadata: { mode: 'fallback', intent },
  };
}

export async function processUnifiedChat(
  userId: string,
  message: string,
  date: string
): Promise<UnifiedChatResult> {
  if (!isLlmConfigured()) {
    return processChatFallback(userId, message);
  }

  const { athleteCtx, chatHistory } = await loadChatContext(userId, date, message);
  const contextBlock = formatAthleteContextForChat(athleteCtx, {
    skipUserQuestion: true,
    skipRecentChat: Boolean(chatHistory.length),
  });

  let raw: {
    coach_message?: string;
    log_food?: string | null;
    log_workout?: string | null;
    log_soreness?: string | null;
    memory_updates?: unknown;
  };

  try {
    const apiMessages = buildCoachApiMessages(
      CHAT_AGENT_SYSTEM_PROMPT,
      contextBlock,
      chatHistory,
      message
    );
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: apiMessages,
      response_format: jsonSchemaResponseFormat(CHAT_AGENT_SCHEMA, 'chat-agent'),
    });
    raw = JSON.parse(response.choices[0]?.message?.content || '{}');
  } catch (err) {
    logLlmError('chat-agent', err);
    return processChatFallback(userId, message);
  }

  const memoryUpdates = mapMemoryUpdates(raw.memory_updates);
  const memoryApplied =
    memoryUpdates.length ? await applyMemoryUpdates(userId, memoryUpdates, date) : [];

  const logLines: string[] = [];
  const metadata: Record<string, unknown> = {
    mode: 'unified',
    memoryApplied,
    actions: [] as string[],
  };

  const foodText = raw.log_food?.trim();
  if (foodText) {
    try {
      const result = await logMealFromText(userId, foodText, undefined, 'chat');
      const line = await formatFoodLogMessageWithRemaining(userId, result.totals, {
        resolved: result.resolved,
        needsClarification: result.parsed.needsClarification,
      });
      logLines.push(line);
      metadata.actions = [...(metadata.actions as string[]), 'log_food'];
      metadata.mealId = result.mealId;
      metadata.totals = result.totals;
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't save that meal: ${e instanceof Error ? e.message : e}`);
    }
  }

  const workoutText = raw.log_workout?.trim();
  if (workoutText) {
    try {
      const result = await logWorkoutFromText(userId, workoutText, 'chat');
      logLines.push(
        formatWorkoutLogMessage(
          result.session,
          result.whoopLink,
          result.stravaLink,
          result.progression,
          result.exerciseProgression
        )
      );
      metadata.actions = [...(metadata.actions as string[]), 'log_workout'];
      metadata.workoutId = result.workoutId;
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't save that workout: ${e instanceof Error ? e.message : e}`);
    }
  }

  const sorenessText = raw.log_soreness?.trim();
  if (sorenessText) {
    try {
      const parsed = await logSorenessFromText(userId, sorenessText);
      if (parsed.entries.length) {
        await logSoreness(userId, parsed.entries);
        logLines.push(formatSorenessLogMessage(parsed.entries));
        metadata.actions = [...(metadata.actions as string[]), 'log_soreness'];
        invalidateTodayBriefCache(userId);
      }
    } catch (e) {
      logLines.push(`Couldn't save soreness: ${e instanceof Error ? e.message : e}`);
    }
  }

  const coachProse = raw.coach_message?.trim() || 'Got it.';
  const response =
    logLines.length > 0 ? `${logLines.join('\n\n')}\n\n${coachProse}` : coachProse;

  await recordLogTurnMemory(userId, message, response);

  return { response, metadata };
}
