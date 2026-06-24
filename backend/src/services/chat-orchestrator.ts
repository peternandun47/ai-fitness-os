/**
 * Unified chat — one LLM turn with full athlete context.
 */

import { CHAT_AGENT_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { CHAT_AGENT_SYSTEM_PROMPT } from '../prompts';
import { buildAthleteContext, formatAthleteContextForChat } from './athlete-context';
import { buildCoachApiMessages } from './coach-messages';
import {
  applyMemoryUpdates,
  formatMemoryForLlm,
  loadCoachMemory,
  recordLogTurnMemory,
  type MemoryUpdate,
} from './coach-memory';
import { getCoachChatContextConfig, buildCoachChatContextForLlm } from './coach-chat-context';
import { getRecentDecisions, formatRecentDecisionsForLlm, logStructuredDecision } from './coach-decision-history';
import {
  getTodayState,
  logWorkoutFromStructured,
  logSoreness,
} from './ledger';
import { queryOne } from '../db/client';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { getChatHistory } from './ui-context';
import {
  formatWorkoutLogMessage,
  formatSorenessLogMessage,
} from './unified-activity-log';
import { executeFoodDiaryActions, parseChatFoodDiaryTurn } from './food-diary-execute';
import { parseSorenessStructured } from './soreness-parser';
import { parseInjuryUpdateStructured, upsertInjuryFromChat } from './injury-update';
import { generateWeeklyReview } from './weekly-review';
import {
  approveWeeklyReviewFromChat,
  formatWeeklyReviewChatResponse,
  weeklyReviewChatActions,
} from './weekly-review-chat';

export interface UnifiedChatOptions {
  requestType?: string;
  contextPrefix?: string;
  channel?: 'main' | 'profile';
}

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

async function loadChatContext(
  userId: string,
  date: string,
  message: string,
  opts?: UnifiedChatOptions
) {
  const [state, goal, coachMemory, chatHistory, recentDecisions] = await Promise.all([
    getTodayState(userId, date),
    queryOne<{ phase_type: string; primary_goal_notes: string }>(
      'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    loadCoachMemory(userId),
    getChatHistory(userId, getCoachChatContextConfig().fetchLimit, { excludeProfile: true }),
    getRecentDecisions(userId),
  ]);

  const athleteCtx = await buildAthleteContext(userId, date, {
    userQuery: message,
    requestType: opts?.requestType ?? 'chat',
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

async function processChatFallback(
  reason: 'no_api_key' | 'llm_error',
  err?: unknown
): Promise<UnifiedChatResult> {
  if (reason === 'no_api_key') {
    return {
      response:
        "I'm your coach, but I need the OpenAI API connected for real conversation. Add OPENAI_API_KEY to backend/.env and restart — then I'll have your WHOOP, Strava, and food diary in context every turn.",
      metadata: { mode: 'fallback', reason: 'no_api_key' },
    };
  }

  const detail = err instanceof Error ? err.message : String(err ?? 'unknown error');
  return {
    response:
      `Coach couldn't reach OpenAI (${detail.slice(0, 160)}). If you just changed schemas, run \`npm run build --workspace=@ai-fitness-os/shared\` and restart the backend.`,
    metadata: { mode: 'fallback', reason: 'llm_error', error: detail },
  };
}

export async function processUnifiedChat(
  userId: string,
  message: string,
  date: string,
  opts?: UnifiedChatOptions
): Promise<UnifiedChatResult> {
  if (!isLlmConfigured()) {
    return processChatFallback('no_api_key');
  }

  const { athleteCtx, chatHistory } = await loadChatContext(userId, date, message, opts);
  let contextBlock = formatAthleteContextForChat(athleteCtx, {
    skipUserQuestion: true,
    skipRecentChat: Boolean(chatHistory.length),
  });
  if (opts?.contextPrefix) {
    contextBlock = `${opts.contextPrefix}\n\n${contextBlock}`;
  }

  let raw: Record<string, unknown>;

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
    return processChatFallback('llm_error', err);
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

  if (raw.approve_weekly_review) {
    try {
      const approved = await approveWeeklyReviewFromChat(userId, message);
      logLines.push(approved.message);
      metadata.actions = [...(metadata.actions as string[]), 'weekly_review_approve'];
      metadata.weeklyReviewApproved = true;
      metadata.weekStartDate = approved.weekStartDate;
      metadata.newCalories = approved.newCalories;
    } catch (e) {
      logLines.push(String(e instanceof Error ? e.message : e));
    }
  } else if (raw.request_weekly_review) {
    const review = await generateWeeklyReview(userId);
    logLines.push(formatWeeklyReviewChatResponse(review));
    metadata.actions = [...(metadata.actions as string[]), 'weekly_review'];
    metadata.weeklyReviewId = review.id;
    metadata.narrative = review.narrative;
    metadata.weeklyReviewActions = weeklyReviewChatActions(review);
    await logStructuredDecision(userId, {
      requestType: 'weekly_review',
      userQuery: message,
      headline: review.narrative.summary.slice(0, 120),
      summary: review.narrative.adjustment || review.narrative.summary,
    });
  }

  const foodDiary = parseChatFoodDiaryTurn(raw);
  const { logLines: foodLines, metadata: diaryMeta } = await executeFoodDiaryActions(userId, date, {
    ...foodDiary,
    userMessage: message,
  });
  logLines.push(...foodLines);
  Object.assign(metadata, diaryMeta);
  if (Array.isArray(diaryMeta.actions)) {
    metadata.actions = [...new Set([...(metadata.actions as string[]), ...diaryMeta.actions])];
  }

  if (raw.log_workout && typeof raw.log_workout === 'object') {
    try {
      const result = await logWorkoutFromStructured(userId, raw.log_workout, 'chat');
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

  const soreness = parseSorenessStructured(raw.log_soreness);
  if (soreness?.entries.length) {
    try {
      await logSoreness(userId, soreness.entries);
      logLines.push(formatSorenessLogMessage(soreness.entries));
      metadata.actions = [...(metadata.actions as string[]), 'log_soreness'];
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't save soreness: ${e instanceof Error ? e.message : e}`);
    }
  }

  const injury = parseInjuryUpdateStructured(raw.injury_update);
  if (injury) {
    try {
      const line = await upsertInjuryFromChat(userId, injury);
      logLines.push(line);
      metadata.actions = [...(metadata.actions as string[]), 'injury_update'];
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't update injury: ${e instanceof Error ? e.message : e}`);
    }
  }

  const coachOut = typeof raw.coach_message === 'string' ? raw.coach_message.trim() : 'Got it.';
  const response = logLines.length > 0 ? `${logLines.join('\n\n')}\n\n${coachOut}` : coachOut;

  await recordLogTurnMemory(userId, message, response);

  return { response, metadata };
}
