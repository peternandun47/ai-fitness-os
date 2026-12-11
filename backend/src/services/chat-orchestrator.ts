/**
 * Unified chat — LLM triage + tiered coach/action calls (sequential or parallel).
 */

import { enrichCoachContextBlock, loadChatContext, mergeContextSlices } from './chat-coach-context';
import {
  correctionContextPrefix,
  inferCorrectionIntent,
  type CorrectionIntent,
} from './chat-correction-intent';
import {
  duplicateMealContextPrefix,
  inferDuplicateMealIntent,
  inferMealLogFollowUp,
  mealLogFollowUpContextPrefix,
} from './meal-log-thread';
import type { ContextSlice } from './chat-context-retrieval';
import { applyMemoryUpdates, type MemoryUpdate } from './coach-memory';
import { logStructuredDecision } from './coach-decision-history';
import {
  logManualActivityBurn,
  logWorkoutFromStructured,
  logSoreness,
} from './ledger';
import { parseManualBurnPayload, tryParseManualBurnFromMessage } from '@apex/shared';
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
import { invalidateAthleteContextCache } from './athlete-context-cache';
import {
  formatWorkoutLogMessage,
  formatSorenessLogMessage,
} from './unified-activity-log';
import { executeFoodDiaryActions, parseChatFoodDiaryTurn } from './food-diary-execute';
import { confirmDiaryChange } from './diary-confirmation';
import { parseExplicitDayReplacement } from './day-total-parse';
import { formatWorkoutClarificationMessage } from './exercise-library';
import { buildPostManualBurnCoachMessage, manualBurnActivityChip } from './post-activity-coach';
import { parseSorenessStructured } from './soreness-parser';
import { parseInjuryUpdateStructured, upsertInjuryFromChat } from './injury-update';
import { generateWeeklyReview } from './weekly-review';
import {
  approveWeeklyReviewFromChat,
  formatWeeklyReviewChatResponse,
  weeklyReviewChatActions,
} from './weekly-review-chat';
import type { ChatMessageRow } from './ui-context';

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

async function prepareChatTurn(
  userId: string,
  date: string,
  message: string,
  opts?: UnifiedChatOptions
) {
  const profileCoach = Boolean(opts?.profileCoach || opts?.channel === 'profile');
  const { chatHistory, memoryContext } = await loadChatContext(userId, date, message, {
    profileCoach,
    requestType: opts?.requestType,
  });

  let triage: ChatTriageResult = { plan: 'coach', contextSlices: [], exerciseQuery: null, trainingDate: null };
  let correctionIntent: CorrectionIntent | null = null;
  let mealLogFollowUp = null as ReturnType<typeof inferMealLogFollowUp>;
  let duplicateMealIntent = null as ReturnType<typeof inferDuplicateMealIntent>;
  if (!profileCoach) {
    triage = await triageChatTurn(message, chatHistory, { anchorDate: date });
    if (triage.plan === 'coach' && parseExplicitDayReplacement(message)) {
      triage = { ...triage, plan: 'actions' };
    }
    correctionIntent = inferCorrectionIntent(message, chatHistory);
    mealLogFollowUp = inferMealLogFollowUp(message, chatHistory);
    duplicateMealIntent = inferDuplicateMealIntent(message, chatHistory);
    if (correctionIntent || mealLogFollowUp || duplicateMealIntent) {
      triage = {
        ...triage,
        plan: 'both',
        contextSlices: mergeContextSlices(triage.contextSlices, ['nutrition_week']),
      };
    }
  }

  const contextPrefix = [
    opts?.contextPrefix,
    correctionIntent ? correctionContextPrefix(correctionIntent) : null,
    mealLogFollowUp ? mealLogFollowUpContextPrefix(mealLogFollowUp) : null,
    duplicateMealIntent ? duplicateMealContextPrefix(duplicateMealIntent) : null,
  ]
    .filter(Boolean)
    .join('\n\n');

  const { contextBlock, slicesApplied } = await enrichCoachContextBlock(userId, date, message, {
    triage,
    contextPrefix: contextPrefix || undefined,
    profileCoach,
    requestType: opts?.requestType,
  });

  return {
    chatHistory,
    memoryContext,
    contextBlock,
    triage,
    profileCoach,
    contextSlicesApplied: slicesApplied,
    correctionIntent,
    contextPrefix: contextPrefix || undefined,
    duplicateMealIntent,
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
      `Coach couldn't reach OpenAI (${detail.slice(0, 160)}). If you just changed schemas, run \`npm run build --workspace=@apex/shared\` and restart the backend.`,
    metadata: { mode: 'fallback', reason: 'llm_error', error: detail },
  };
}

async function approveFromChat(userId: string, message: string): Promise<UnifiedChatResult> {
  try {
    const approved = await approveWeeklyReviewFromChat(userId, message);
    return {
      response: approved.message,
      metadata: {
        actions: ['weekly_review_approve'],
        weeklyReviewApproved: true,
        weekStartDate: approved.weekStartDate,
        newCalories: approved.newCalories,
      },
    };
  } catch (error) {
    return { response: error instanceof Error ? error.message : String(error), metadata: { actions: [] } };
  }
}

async function executeChatActions(
  userId: string,
  date: string,
  message: string,
  raw: Record<string, unknown>,
  activityNotes: string[],
  metadata: Record<string, unknown>,
  chatHistory: ChatMessageRow[]
) {
  if (raw.request_weekly_review) {
    const review = await generateWeeklyReview(userId, undefined, { narratives: true });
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
      invalidateAthleteContextCache(userId, date);
    } catch (e) {
      activityNotes.push(`Couldn't save activity burn: ${e instanceof Error ? e.message : e}`);
    }
  }

  if (!manualBurn) {
    const { logLines: foodLines, metadata: diaryMeta } = await executeFoodDiaryActions(userId, date, {
      ...foodDiary,
      userMessage: message,
      chatHistory,
    });
    activityNotes.push(...foodLines);
    const { actions: diaryActions, ...diaryDetails } = diaryMeta;
    Object.assign(metadata, diaryDetails);
    if (Array.isArray(diaryActions) && diaryActions.length) {
      invalidateAthleteContextCache(userId, date);
      metadata.actions = [...new Set([...(metadata.actions as string[]), ...diaryActions])];
    }
  } else if (foodDiary.apply_macro_day_total || foodDiary.log_meal) {
    metadata.skippedFoodActionsBecauseBurn = true;
  }

  if (raw.log_workout && typeof raw.log_workout === 'object') {
    try {
      const lw = raw.log_workout as Record<string, unknown>;
      const actionClarify = Array.isArray(lw.needs_clarification)
        ? lw.needs_clarification.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];

      if (actionClarify.length) {
        activityNotes.push(formatWorkoutClarificationMessage(actionClarify));
        metadata.workoutClarification = true;
      } else {
        const result = await logWorkoutFromStructured(userId, raw.log_workout, 'chat');
        if (!result.ok) {
          activityNotes.push(formatWorkoutClarificationMessage(result.needsClarification));
          metadata.workoutClarification = true;
        } else {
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
          metadata.loggedWorkoutSession = result.session;
          invalidateTodayBriefCache(userId);
          invalidateAthleteContextCache(userId, date);
        }
      }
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
      invalidateAthleteContextCache(userId, date);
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
      invalidateAthleteContextCache(userId, date);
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

async function applyDuplicateMealFallback(
  userId: string,
  date: string,
  message: string,
  duplicateIntent: ReturnType<typeof inferDuplicateMealIntent>,
  metadata: Record<string, unknown>,
  activityNotes: string[],
  chatHistory: ChatMessageRow[]
) {
  if (!duplicateIntent || metadata.diaryConfirmation) return;

  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];
  if (actions.includes('dedupe_meal')) return;

  const { logLines, metadata: diaryMeta } = await executeFoodDiaryActions(userId, date, {
    log_meal: null,
    apply_macro_day_total: false,
    clear_day_meals: false,
    macro_day_totals: null,
    update_day_fiber_g: null,
    dedupe_meal_type: duplicateIntent.mealType,
    userMessage: message,
    chatHistory,
  });

  activityNotes.push(...logLines);
  const { actions: diaryActions, ...diaryDetails } = diaryMeta;
  Object.assign(metadata, diaryDetails);
  if (Array.isArray(diaryActions)) {
    metadata.actions = [...new Set([...(metadata.actions as string[]), ...diaryActions])];
  }
  metadata.duplicateMealFallbackApplied = true;
  invalidateAthleteContextCache(userId, date);
}

async function applyCorrectionFallback(
  userId: string,
  date: string,
  message: string,
  correctionIntent: CorrectionIntent | null | undefined,
  metadata: Record<string, unknown>,
  activityNotes: string[]
) {
  if (metadata.diaryConfirmation || !correctionIntent || correctionIntent.kind !== 'fiber' || correctionIntent.fiberG == null) return;

  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];
  if (actions.includes('update_day_fiber')) return;
  const totals = metadata.totals as { fiberBest?: number | null } | undefined;
  if (actions.includes('macro_day_total') && totals?.fiberBest != null) return;

  const { logLines, metadata: diaryMeta } = await executeFoodDiaryActions(userId, date, {
    log_meal: null,
    apply_macro_day_total: false,
    clear_day_meals: false,
    macro_day_totals: null,
    update_day_fiber_g: correctionIntent.fiberG,
    dedupe_meal_type: null,
    userMessage: message,
  });

  activityNotes.push(...logLines);
  const { actions: diaryActions, ...diaryDetails } = diaryMeta;
  Object.assign(metadata, diaryDetails);
  if (Array.isArray(diaryActions)) {
    metadata.actions = [...new Set([...(metadata.actions as string[]), ...diaryActions])];
  }
  metadata.correctionFallbackApplied = true;
  invalidateAthleteContextCache(userId, date);
}

function fallbackReplyForCorrection(
  correctionIntent: CorrectionIntent | null | undefined,
  metadata: Record<string, unknown>
): string {
  if (!correctionIntent) return '';

  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];

  if (correctionIntent.kind === 'fiber') {
    if (actions.includes('update_day_fiber')) {
      const fg = metadata.fiberBest ?? correctionIntent.fiberG;
      return typeof fg === 'number'
        ? `Got it — fiber is now ${fg}g in your diary. The nutrition table should show that after refresh.`
        : `Fiber is updated in your diary. Check the nutrition table.`;
    }
    if (correctionIntent.fiberG != null) {
      return `Say "set fiber to ${correctionIntent.fiberG}g" and I'll write it to the diary — the table was still estimating from food names.`;
    }
    return `What fiber total should I save for today? Give me the grams from your log.`;
  }

  if (correctionIntent.kind === 'diary_followup') {
    return `Something from your last log didn't stick — tell me the exact number or field to fix and I'll save it.`;
  }

  return '';
}

function coachReplyFromMetadata(
  metadata: Record<string, unknown>,
  raw: Record<string, unknown>,
  plan?: ChatPlan
): string {
  for (const reply of [metadata.diaryConfirmation, metadata.weeklyReviewText]) {
    if (typeof reply === 'string' && reply) return reply;
  }
  const postFood = postFoodCoachFromMetadata(metadata);
  const postActivity = postActivityCoachFromMetadata(metadata);
  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];
  const fiberFix = actions.includes('update_day_fiber') && postFood;
  const mealLogged = actions.includes('log_meal') && postFood;
  const dedupeFixed = actions.includes('dedupe_meal') && postFood;

  if (plan === 'both') {
    const coachMsg = typeof raw.coach_message === 'string' ? raw.coach_message.trim() : '';
    // After a fiber DB fix, lead with the concrete save line — coach LLM often over-promises.
    if (fiberFix) {
      return coachMsg ? `${postFood}\n\n${coachMsg}` : postFood;
    }
    if (mealLogged || dedupeFixed) {
      return postFood;
    }
    if (coachMsg) return coachMsg;
  }

  if ((mealLogged || dedupeFixed) && postFood) {
    return postFood;
  }

  return postActivity || postFood || (typeof raw.coach_message === 'string' ? raw.coach_message.trim() : '');
}

export async function processUnifiedChat(
  userId: string,
  message: string,
  date: string,
  opts?: UnifiedChatOptions
): Promise<UnifiedChatResult> {
  if (opts?.channel !== 'profile' && !opts?.profileCoach) {
    const confirmed = await confirmDiaryChange(userId, message);
    if (confirmed) return confirmed;
    if (/^approve adjustment\b/i.test(message.trim())) return approveFromChat(userId, message);
  }
  if (!isLlmConfigured()) {
    return processChatFallback('no_api_key');
  }

  const profileCoach = Boolean(opts?.profileCoach || opts?.channel === 'profile');
  const prepared = await prepareChatTurn(userId, date, message, opts);
  const { chatHistory, contextBlock, triage, contextSlicesApplied, correctionIntent, contextPrefix, duplicateMealIntent } =
    prepared;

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
    correctionIntent: correctionIntent?.kind ?? null,
  };

  try {
    if (profileCoach) {
      raw = await callCoachLlm(contextBlock, chatHistory, message);
      memoryUpdates.push(...mapMemoryUpdates(raw.memory_updates));
    } else if (triage.plan === 'coach') {
      raw = await callCoachLlm(contextBlock, chatHistory, message);
      memoryUpdates.push(...mapMemoryUpdates(raw.memory_updates));
    } else if (triage.plan === 'actions') {
      raw = await callActionLlm(contextBlock, chatHistory, message, false, userId);
      await executeChatActions(userId, date, message, raw, activityNotes, metadata, chatHistory);
      await applyCorrectionFallback(userId, date, message, correctionIntent, metadata, activityNotes);
      await applyDuplicateMealFallback(userId, date, message, duplicateMealIntent, metadata, activityNotes, chatHistory);
      if (postActivityCoachFromMetadata(metadata) || postFoodCoachFromMetadata(metadata)) {
        memoryUpdates.push(
          ...mapMemoryUpdates(await extractMemoryFromUserTurn(message, prepared.memoryContext, contextBlock))
        );
      }
    } else if (triage.plan === 'both') {
      raw = await callActionLlm(contextBlock, chatHistory, message, true, userId);
      await executeChatActions(userId, date, message, raw, activityNotes, metadata, chatHistory);
      await applyCorrectionFallback(userId, date, message, correctionIntent, metadata, activityNotes);
      await applyDuplicateMealFallback(userId, date, message, duplicateMealIntent, metadata, activityNotes, chatHistory);
      const reply = coachReplyFromMetadata(metadata, {});
      if (metadata.diaryConfirmation || metadata.weeklyReviewText) return { response: reply, metadata };
      const refreshed = await enrichCoachContextBlock(userId, date, message, {
        triage,
        metadata,
        activityNotes,
        afterActions: true,
        contextPrefix,
        requestType: opts?.requestType,
      });
      metadata.contextSlicesAfterAction = refreshed.slicesApplied;
      const coach = await callCoachLlm(refreshed.contextBlock, chatHistory, message);
      raw = { ...raw, ...coach };
      memoryUpdates.push(...mapMemoryUpdates(coach.memory_updates));
    }

    if (memoryUpdates.length) {
      metadata.memoryApplied = await applyMemoryUpdates(userId, memoryUpdates, date);
    }
  } catch (err) {
    logLlmError(profileCoach ? 'chat-coach' : 'chat-pipeline', err);
    if (metadata.mealId || metadata.workoutId) {
      return { response: coachReplyFromMetadata(metadata, {}) || activityNotes.join('\n'), metadata };
    }
    return processChatFallback('llm_error', err);
  }

  const response =
    coachReplyFromMetadata(metadata, raw, triage.plan) ||
    fallbackReplyForCorrection(correctionIntent, metadata) ||
      activityNotes.join('\n') ||
      'Got it.';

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
  if (opts?.channel !== 'profile' && !opts?.profileCoach) {
    const result = await confirmDiaryChange(userId, message)
      ?? (/^approve adjustment\b/i.test(message.trim()) ? await approveFromChat(userId, message) : null);
    if (result) {
      yield { type: 'done', ...result };
      return;
    }
  }
  if (!isLlmConfigured()) {
    const fallback = await processChatFallback('no_api_key');
    yield { type: 'token', text: fallback.response };
    yield { type: 'done', response: fallback.response, metadata: fallback.metadata };
    return;
  }

  const prepared = await prepareChatTurn(userId, date, message, opts);
  const {
    chatHistory,
    memoryContext,
    contextBlock,
    triage,
    profileCoach,
    contextSlicesApplied,
    correctionIntent,
    contextPrefix,
    duplicateMealIntent,
  } = prepared;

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
    correctionIntent: correctionIntent?.kind ?? null,
  };

  try {
    const needsAction = !profileCoach && (triage.plan === 'actions' || triage.plan === 'both');
    const needsCoachStream =
      profileCoach || triage.plan === 'coach' || triage.plan === 'both';

    let coachContextBlock = contextBlock;

    if (needsAction) {
      actionRaw = await callActionLlm(contextBlock, chatHistory, message, needsCoachStream, userId);
      await executeChatActions(userId, date, message, actionRaw, activityNotes, metadata, chatHistory);
      await applyCorrectionFallback(userId, date, message, correctionIntent, metadata, activityNotes);
      await applyDuplicateMealFallback(userId, date, message, duplicateMealIntent, metadata, activityNotes, chatHistory);
    }

    const actionReply = metadata.diaryConfirmation ?? metadata.weeklyReviewText;
    if (typeof actionReply === 'string') {
      yield { type: 'done', response: actionReply, metadata };
      return;
    }

    if (triage.plan === 'both') {
      const refreshed = await enrichCoachContextBlock(userId, date, message, {
        triage,
        metadata,
        activityNotes,
        afterActions: true,
        contextPrefix,
        requestType: opts?.requestType,
      });
      coachContextBlock = refreshed.contextBlock;
      metadata.contextSlicesAfterAction = refreshed.slicesApplied;
    }

    const postActivity = postActivityCoachFromMetadata(metadata);
    const postFood = postFoodCoachFromMetadata(metadata);
    const streamBothCoach = triage.plan === 'both' && needsCoachStream;

    if (streamBothCoach) {
      for await (const token of streamCoachText(coachContextBlock, chatHistory, message)) {
        coachText += token;
        yield { type: 'token', text: token };
      }
    } else if (postActivity) {
      coachText = postActivity;
      yield { type: 'token', text: postActivity };
    } else if (postFood) {
      coachText = postFood;
      yield { type: 'token', text: postFood };
    } else if (needsCoachStream) {
      for await (const token of streamCoachText(coachContextBlock, chatHistory, message)) {
        coachText += token;
        yield { type: 'token', text: token };
      }
    } else if (triage.plan === 'actions' && actionRaw) {
      coachText = typeof actionRaw.coach_message === 'string' ? actionRaw.coach_message.trim() : '';
      if (coachText) yield { type: 'token', text: coachText };
    }

    const userMemoryPromise =
      needsCoachStream || profileCoach || postFood || postActivity
        ? extractMemoryFromUserTurn(message, memoryContext, coachContextBlock)
        : null;

    if (streamBothCoach || (needsCoachStream && !postFood && !postActivity) || profileCoach) {
      const memoryUpdates = mapMemoryUpdates(
        await collectStreamMemoryUpdates(
          message,
          coachText,
          memoryContext,
          coachContextBlock,
          userMemoryPromise
        )
      );
      if (memoryUpdates.length) {
        metadata.memoryApplied = await applyMemoryUpdates(userId, memoryUpdates, date);
      }
    } else if (postFood || postActivity) {
      const memoryUpdates = mapMemoryUpdates(await userMemoryPromise!);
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
      coachReplyFromMetadata(metadata, { coach_message: coachText }, triage.plan) ||
      coachText.trim() ||
      fallbackReplyForCorrection(correctionIntent, metadata) ||
      activityNotes.join('\n') ||
      'Got it.';
    yield { type: 'done', response, metadata };
  } catch (err) {
    logLlmError('chat-stream', err);
    if (metadata.mealId || metadata.workoutId) {
      yield { type: 'done', response: coachReplyFromMetadata(metadata, {}) || activityNotes.join('\n'), metadata };
      return;
    }
    const fallback = await processChatFallback('llm_error', err);
    yield { type: 'error', error: fallback.response };
    yield { type: 'done', response: fallback.response, metadata: fallback.metadata };
  }
}
