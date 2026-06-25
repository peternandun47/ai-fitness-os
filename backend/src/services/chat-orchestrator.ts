/**
 * Unified chat — LLM triage + tiered coach/action calls (sequential or parallel).
 */

import { buildAthleteContext, formatAthleteContextForChat } from './athlete-context';
import {
  applyMemoryUpdates,
  formatMemoryForLlm,
  loadCoachMemory,
  type MemoryUpdate,
} from './coach-memory';
import { getCoachChatContextConfig, buildCoachChatContextForLlm } from './coach-chat-context';
import { getRecentDecisions, formatRecentDecisionsForLlm, logStructuredDecision } from './coach-decision-history';
import {
  getTodayState,
  logManualActivityBurn,
  logWorkoutFromStructured,
  logSoreness,
} from './ledger';
import { parseManualBurnPayload, tryParseManualBurnFromMessage } from '@ai-fitness-os/shared';
import { queryOne } from '../db/client';
import { fetchChatContextExtras, type ContextSlice } from './chat-context-retrieval';
import {
  callActionLlm,
  callCoachLlm,
  collectStreamMemoryUpdates,
  extractMemoryFromUserTurn,
  streamCoachText,
  triageChatTurn,
  type ChatPlan,
  type ChatTriageResult,
} from './chat-llm';
import { isLlmConfigured, logLlmError } from './llm-config';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { getChatHistory } from './ui-context';
import {
  formatWorkoutLogMessage,
  formatSorenessLogMessage,
} from './unified-activity-log';
import { executeFoodDiaryActions, parseChatFoodDiaryTurn } from './food-diary-execute';
import { buildPostManualBurnCoachMessage, manualBurnActivityChip } from './post-activity-coach';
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
  profileCoach?: boolean;
}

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

  return { athleteCtx, chatHistory, memoryContext: formatMemoryForLlm(coachMemory) };
}

async function prepareChatTurn(
  userId: string,
  date: string,
  message: string,
  opts?: UnifiedChatOptions
) {
  const { athleteCtx, chatHistory, memoryContext } = await loadChatContext(userId, date, message, opts);
  const profileCoach = Boolean(opts?.profileCoach || opts?.channel === 'profile');

  let triage: ChatTriageResult = { plan: 'coach', contextSlices: [] };
  if (!profileCoach) {
    triage = await triageChatTurn(message, chatHistory);
  }

  let contextBlock = formatAthleteContextForChat(athleteCtx, {
    skipUserQuestion: true,
    skipRecentChat: Boolean(chatHistory.length),
  });
  if (opts?.contextPrefix) {
    contextBlock = `${opts.contextPrefix}\n\n${contextBlock}`;
  }

  let contextSlicesApplied: ContextSlice[] = [];
  if (!profileCoach && triage.contextSlices.length) {
    const extras = await fetchChatContextExtras(userId, date, triage.contextSlices);
    if (extras.text) {
      contextBlock = `${contextBlock}\n\n${extras.text}`;
      contextSlicesApplied = extras.slices;
    }
  }

  return {
    athleteCtx,
    chatHistory,
    memoryContext,
    contextBlock,
    triage,
    profileCoach,
    contextSlicesApplied,
  };
}

async function processChatFallback(
  reason: 'no_api_key' | 'llm_error',
  err?: unknown
): Promise<UnifiedChatResult> {
  if (reason === 'no_api_key') {
    return {
      response:
        "I'm your coach, but I need the OpenAI API connected for real conversation. Add OPENAI_API_KEY to backend/.env and restart. Then I'll have your WHOOP, Strava, and food diary in context every turn.",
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

async function executeChatActions(
  userId: string,
  date: string,
  message: string,
  raw: Record<string, unknown>,
  activityNotes: string[],
  metadata: Record<string, unknown>
) {
  if (raw.approve_weekly_review) {
    try {
      const approved = await approveWeeklyReviewFromChat(userId, message);
      activityNotes.push(approved.message);
      metadata.actions = [...(metadata.actions as string[]), 'weekly_review_approve'];
      metadata.weeklyReviewApproved = true;
      metadata.weekStartDate = approved.weekStartDate;
      metadata.newCalories = approved.newCalories;
    } catch (e) {
      activityNotes.push(String(e instanceof Error ? e.message : e));
    }
  } else if (raw.request_weekly_review) {
    const review = await generateWeeklyReview(userId);
    metadata.weeklyReviewText = formatWeeklyReviewChatResponse(review);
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
  const manualBurn = resolveManualBurn(raw, message);
  if (manualBurn) {
    try {
      const result = await logManualActivityBurn(userId, date, {
        caloriesKcal: manualBurn.calories_kcal,
        label: manualBurn.activity_label,
        durationMin: manualBurn.duration_min,
      });
      activityNotes.push(manualBurnActivityChip());
      metadata.postActivityCoach = await buildPostManualBurnCoachMessage(userId, date, result);
      metadata.actions = [...(metadata.actions as string[]), 'log_manual_burn'];
      metadata.manualBurnKcal = result.caloriesKcal;
      invalidateTodayBriefCache(userId, date);
    } catch (e) {
      activityNotes.push(`Couldn't save activity burn: ${e instanceof Error ? e.message : e}`);
    }
  }

  if (!manualBurn) {
    const { logLines: foodLines, metadata: diaryMeta } = await executeFoodDiaryActions(userId, date, {
      ...foodDiary,
      userMessage: message,
    });
    activityNotes.push(...foodLines);
    Object.assign(metadata, diaryMeta);
    if (Array.isArray(diaryMeta.actions)) {
      metadata.actions = [...new Set([...(metadata.actions as string[]), ...diaryMeta.actions])];
    }
  } else if (foodDiary.apply_macro_day_total || foodDiary.log_meal) {
    metadata.skippedFoodActionsBecauseBurn = true;
  }

  if (raw.log_workout && typeof raw.log_workout === 'object') {
    try {
      const result = await logWorkoutFromStructured(userId, raw.log_workout, 'chat');
      activityNotes.push(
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
      activityNotes.push(`Couldn't save that workout: ${e instanceof Error ? e.message : e}`);
    }
  }

  const soreness = parseSorenessStructured(raw.log_soreness);
  if (soreness?.entries.length) {
    try {
      await logSoreness(userId, soreness.entries);
      activityNotes.push(formatSorenessLogMessage(soreness.entries));
      metadata.actions = [...(metadata.actions as string[]), 'log_soreness'];
      invalidateTodayBriefCache(userId);
    } catch (e) {
      activityNotes.push(`Couldn't save soreness: ${e instanceof Error ? e.message : e}`);
    }
  }

  const injury = parseInjuryUpdateStructured(raw.injury_update);
  if (injury) {
    try {
      const line = await upsertInjuryFromChat(userId, injury);
      activityNotes.push(line);
      metadata.actions = [...(metadata.actions as string[]), 'injury_update'];
      invalidateTodayBriefCache(userId);
    } catch (e) {
      activityNotes.push(`Couldn't update injury: ${e instanceof Error ? e.message : e}`);
    }
  }
}

function postFoodCoachFromMetadata(metadata: Record<string, unknown>): string {
  return typeof metadata.postFoodCoach === 'string' ? metadata.postFoodCoach.trim() : '';
}

function postActivityCoachFromMetadata(metadata: Record<string, unknown>): string {
  return typeof metadata.postActivityCoach === 'string' ? metadata.postActivityCoach.trim() : '';
}

function resolveManualBurn(raw: Record<string, unknown>, message: string) {
  return parseManualBurnPayload(raw.log_manual_burn) ?? tryParseManualBurnFromMessage(message);
}

function coachReplyFromMetadata(
  metadata: Record<string, unknown>,
  raw: Record<string, unknown>
): string {
  return (
    postActivityCoachFromMetadata(metadata) ||
    postFoodCoachFromMetadata(metadata) ||
    (typeof raw.coach_message === 'string' ? raw.coach_message.trim() : '')
  );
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

  const profileCoach = Boolean(opts?.profileCoach || opts?.channel === 'profile');
  const prepared = await prepareChatTurn(userId, date, message, opts);
  const { chatHistory, contextBlock, triage, contextSlicesApplied } = prepared;

  let raw: Record<string, unknown> = {};
  let triagePlan: string = profileCoach ? 'profile_coach' : triage.plan;

  const memoryUpdates: MemoryUpdate[] = [];
  const activityNotes: string[] = [];
  const metadata: Record<string, unknown> = {
    mode: profileCoach ? 'profile_coach' : 'pipeline',
    triagePlan,
    contextSlices: contextSlicesApplied,
    memoryApplied: [] as string[],
    actions: [] as string[],
    activityNotes,
  };

  try {
    if (profileCoach) {
      raw = await callCoachLlm(contextBlock, chatHistory, message);
      memoryUpdates.push(...mapMemoryUpdates(raw.memory_updates));
    } else if (triage.plan === 'coach') {
      raw = await callCoachLlm(contextBlock, chatHistory, message);
      memoryUpdates.push(...mapMemoryUpdates(raw.memory_updates));
    } else if (triage.plan === 'actions') {
      raw = await callActionLlm(contextBlock, chatHistory, message, false);
      await executeChatActions(userId, date, message, raw, activityNotes, metadata);
      if (postActivityCoachFromMetadata(metadata) || postFoodCoachFromMetadata(metadata)) {
        memoryUpdates.push(
          ...mapMemoryUpdates(await extractMemoryFromUserTurn(message, prepared.memoryContext, contextBlock))
        );
      }
    } else {
      raw = await callActionLlm(contextBlock, chatHistory, message, true);
      await executeChatActions(userId, date, message, raw, activityNotes, metadata);
      const postActivity = postActivityCoachFromMetadata(metadata);
      const postFood = postFoodCoachFromMetadata(metadata);
      if (!postActivity && !postFood) {
        const coach = await callCoachLlm(contextBlock, chatHistory, message);
        raw = { ...raw, ...coach };
        memoryUpdates.push(...mapMemoryUpdates(coach.memory_updates));
      } else {
        memoryUpdates.push(
          ...mapMemoryUpdates(await extractMemoryFromUserTurn(message, prepared.memoryContext, contextBlock))
        );
      }
    }

    if (triage.plan === 'coach' || profileCoach) {
      await executeChatActions(userId, date, message, raw, activityNotes, metadata);
    }

    if (memoryUpdates.length) {
      metadata.memoryApplied = await applyMemoryUpdates(userId, memoryUpdates, date);
    }
  } catch (err) {
    logLlmError(profileCoach ? 'chat-coach' : 'chat-pipeline', err);
    return processChatFallback('llm_error', err);
  }

  const response = coachReplyFromMetadata(metadata, raw) || (activityNotes.length ? 'Done.' : 'Got it.');

  return { response, metadata };
}

export type ChatStreamEvent =
  | { type: 'token'; text: string }
  | { type: 'meta'; metadata: Record<string, unknown> }
  | { type: 'done'; response: string; metadata: Record<string, unknown> }
  | { type: 'error'; error: string };

/** Stream coach tokens; food logs run first so coaching uses post-save numbers. */
export async function* processUnifiedChatStream(
  userId: string,
  message: string,
  date: string,
  opts?: UnifiedChatOptions
): AsyncGenerator<ChatStreamEvent> {
  if (!isLlmConfigured()) {
    const fallback = await processChatFallback('no_api_key');
    yield { type: 'token', text: fallback.response };
    yield { type: 'done', response: fallback.response, metadata: fallback.metadata };
    return;
  }

  const prepared = await prepareChatTurn(userId, date, message, opts);
  const { chatHistory, memoryContext, contextBlock, triage, profileCoach, contextSlicesApplied } =
    prepared;

  const activityNotes: string[] = [];
  let triagePlan: ChatPlan | 'profile_coach' = profileCoach ? 'profile_coach' : triage.plan;
  let coachText = '';
  let actionRaw: Record<string, unknown> | undefined;

  const metadata: Record<string, unknown> = {
    mode: profileCoach ? 'profile_coach' : 'pipeline_stream',
    triagePlan,
    contextSlices: contextSlicesApplied,
    memoryApplied: [] as string[],
    actions: [] as string[],
    activityNotes,
  };

  try {
    const needsAction = !profileCoach && (triage.plan === 'actions' || triage.plan === 'both');
    const needsCoachStream =
      profileCoach || triage.plan === 'coach' || triage.plan === 'both';

    if (needsAction) {
      actionRaw = await callActionLlm(contextBlock, chatHistory, message, needsCoachStream);
      await executeChatActions(userId, date, message, actionRaw, activityNotes, metadata);
    }

    const postActivity = postActivityCoachFromMetadata(metadata);
    const postFood = postFoodCoachFromMetadata(metadata);

    if (postActivity) {
      coachText = postActivity;
      yield { type: 'token', text: postActivity };
    } else if (postFood) {
      coachText = postFood;
      yield { type: 'token', text: postFood };
    } else if (needsCoachStream) {
      for await (const token of streamCoachText(contextBlock, chatHistory, message)) {
        coachText += token;
        yield { type: 'token', text: token };
      }
    } else if (triage.plan === 'actions' && actionRaw) {
      coachText = typeof actionRaw.coach_message === 'string' ? actionRaw.coach_message.trim() : '';
      if (coachText) yield { type: 'token', text: coachText };
    }

    const userMemoryPromise =
      needsCoachStream || profileCoach || postFood || postActivity
        ? extractMemoryFromUserTurn(message, memoryContext, contextBlock)
        : null;

    if (needsCoachStream || profileCoach || postFood || postActivity) {
      const memoryUpdates = mapMemoryUpdates(
        postFood || postActivity
          ? await userMemoryPromise!
          : await collectStreamMemoryUpdates(
              message,
              coachText,
              memoryContext,
              contextBlock,
              userMemoryPromise
            )
      );
      if (memoryUpdates.length) {
        metadata.memoryApplied = await applyMemoryUpdates(userId, memoryUpdates, date);
      }
    } else {
      const memoryUpdates = mapMemoryUpdates(
        await extractMemoryFromUserTurn(message, memoryContext, contextBlock)
      );
      if (memoryUpdates.length) {
        metadata.memoryApplied = await applyMemoryUpdates(userId, memoryUpdates, date);
      }
    }

    metadata.activityNotes = activityNotes;
    yield { type: 'meta', metadata: { ...metadata } };

    const response =
      postActivityCoachFromMetadata(metadata) ||
      postFoodCoachFromMetadata(metadata) ||
      coachText.trim() ||
      (activityNotes.length ? 'Done.' : 'Got it.');
    yield { type: 'done', response, metadata };
  } catch (err) {
    logLlmError('chat-stream', err);
    const fallback = await processChatFallback('llm_error', err);
    yield { type: 'error', error: fallback.response };
    yield { type: 'done', response: fallback.response, metadata: fallback.metadata };
  }
}
