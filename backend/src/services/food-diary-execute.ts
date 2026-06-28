import {
  parseLogMealPayload,
  parseMacroDayTotalsPayload,
  toNormalizedMealLog,
  macroEstimatesFromDayTotals,
  type ChatFoodDiaryTurn,
  type LogMealPayload,
} from '@ai-fitness-os/shared';
import {
  clearDayMeals,
  dedupeMealsByType,
  logMealFromLlmEstimate,
  replaceDayMealsWithMacroEstimates,
  updateDayFiberG,
} from './ledger';
import { validateMealPayload, validateMacroDayTotals } from './food-llm-validate';
import { resolveChatMealPayload } from './food-meal-resolve';
import {
  inferDuplicateMealIntent,
  inferMealLogFollowUp,
  isMealClarificationPending,
  stubMealPayloadFromThread,
} from './meal-log-thread';
import type { ChatMessageRow } from './ui-context';
import {
  buildPostFoodLogCoachMessage,
  foodDiaryActivityChip,
} from './post-food-log-coach';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { parseFiberGFromText } from './chat-correction-intent';
import { looksLikeDayTotalMessage, parseDayTotalsFromMessage } from './day-total-parse';
import type { MealType } from '@ai-fitness-os/shared';

export interface FoodDiaryExecuteResult {
  logLines: string[];
  metadata: Record<string, unknown>;
}

export interface FoodDiaryExecuteInput extends ChatFoodDiaryTurn {
  userMessage: string;
  chatHistory?: ChatMessageRow[];
}

/** Execute food diary writes from LLM structured fields only. */
export async function executeFoodDiaryActions(
  userId: string,
  date: string,
  input: FoodDiaryExecuteInput
): Promise<FoodDiaryExecuteResult> {
  const logLines: string[] = [];
  const metadata: Record<string, unknown> = { actions: [] as string[] };

  if (input.dedupe_meal_type) {
    try {
      const result = await dedupeMealsByType(userId, date, input.dedupe_meal_type);
      metadata.actions = [...(metadata.actions as string[]), 'dedupe_meal'];
      metadata.dedupeRemovedCount = result.removedCount;
      metadata.mealId = result.keptMealId;
      if (result.removedCount > 0) {
        logLines.push(`${input.dedupe_meal_type} deduped in diary`);
      }
      const label = input.dedupe_meal_type;
      metadata.postFoodCoach =
        result.removedCount > 0
          ? `Removed ${result.removedCount} duplicate ${label} ${result.removedCount === 1 ? 'entry' : 'entries'} — kept your most complete log${result.keptCalories != null ? ` (~${Math.round(result.keptCalories)} kcal)` : ''}.`
          : `I only see one ${label} in your diary today — nothing duplicate to remove. Tell me the kcal if you want the numbers fixed instead.`;
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't fix duplicate meals: ${e instanceof Error ? e.message : e}`);
    }
    return { logLines, metadata };
  }

  if (input.clear_day_meals) {
    try {
      const result = await clearDayMeals(userId, date);
      logLines.push(foodDiaryActivityChip('clear'));
      metadata.actions = [...(metadata.actions as string[]), 'clear_day_meals'];
      metadata.clearedMealCount = result.clearedCount;
      metadata.postFoodCoach = await buildPostFoodLogCoachMessage(userId, date, {
        kind: 'clear',
        userMessage: input.userMessage,
      });
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't clear today's diary: ${e instanceof Error ? e.message : e}`);
    }
    return { logLines, metadata };
  }

  let mealPayload = parseLogMealPayload(input.log_meal);
  if (!mealPayload) {
    const followUp = input.chatHistory?.length
      ? inferMealLogFollowUp(input.userMessage, input.chatHistory)
      : null;
    if (followUp) {
      mealPayload = stubMealPayloadFromThread(followUp.threadText, followUp.mealType);
    }
  }

  if (mealPayload) {
    try {
      const forceSave = Boolean(
        input.chatHistory?.length && isMealClarificationPending(input.chatHistory)
      );

      let payload = mealPayload;
      let estimateAssumptions: string[] = [];
      let estimateConfidence: number | undefined;

      try {
        const resolved = await resolveChatMealPayload(input.userMessage, mealPayload, {
          chatHistory: input.chatHistory,
          forceSave,
        });
        payload = resolved.payload;
        estimateAssumptions = resolved.assumptions;
        estimateConfidence = resolved.confidence;
      } catch {
        metadata.mealEstimateFallback = true;
      }

      const result = await logMealFromStructuredPayload(userId, date, payload, 'chat', undefined, {
        estimateAssumptions,
      });
      logLines.push(foodDiaryActivityChip('meal'));
      metadata.actions = [...(metadata.actions as string[]), 'log_meal'];
      metadata.mealId = result.mealId;
      metadata.totals = result.totals;
      metadata.mealValidation = result.validation;
      metadata.postFoodCoach = await buildPostFoodLogCoachMessage(userId, date, {
        totals: result.totals,
        kind: 'meal',
        userMessage: input.userMessage,
        estimateAssumptions,
        confidence: estimateConfidence,
      });
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't save that meal: ${e instanceof Error ? e.message : e}`);
    }
    return { logLines, metadata };
  }

  if (input.apply_macro_day_total) {
    let totals = parseMacroDayTotalsPayload(input.macro_day_totals);
    if (totals) {
      if (totals.fiber_g == null) {
        const fromMessage = parseFiberGFromText(input.userMessage);
        if (fromMessage != null) totals = { ...totals, fiber_g: fromMessage };
      }
      totals = await validateMacroDayTotals(totals, input.userMessage);
      try {
        const estimates = macroEstimatesFromDayTotals(totals);
        const result = await replaceDayMealsWithMacroEstimates(userId, date, estimates);
        let dayTotals = result.totals;
        if (dayTotals.fiberBest == null) {
          const fromMessage = parseFiberGFromText(input.userMessage);
          if (fromMessage != null) {
            const fiberResult = await updateDayFiberG(userId, date, fromMessage);
            dayTotals = { ...dayTotals, fiberBest: fiberResult.fiberBest };
          }
        }
        logLines.push(foodDiaryActivityChip('day_total'));
        metadata.actions = [...(metadata.actions as string[]), 'macro_day_total'];
        metadata.macroFinalize = true;
        metadata.mealId = result.mealId;
        metadata.totals = dayTotals;
        metadata.postFoodCoach = await buildPostFoodLogCoachMessage(userId, date, {
          totals: dayTotals,
          kind: 'day_total',
          userMessage: input.userMessage,
        });
        invalidateTodayBriefCache(userId);
      } catch (e) {
        logLines.push(`Couldn't update day total: ${e instanceof Error ? e.message : e}`);
      }
    } else {
      metadata.macroDayTotalMissingNumbers = true;
    }
  }

  if (input.update_day_fiber_g != null && !input.apply_macro_day_total) {
    try {
      const result = await updateDayFiberG(userId, date, input.update_day_fiber_g);
      logLines.push(foodDiaryActivityChip('fiber'));
      metadata.actions = [...(metadata.actions as string[]), 'update_day_fiber'];
      metadata.mealId = result.mealId;
      metadata.fiberBest = result.fiberBest;
      metadata.postFoodCoach = `Fiber is now ${result.fiberBest}g in your diary — the nutrition table should match that, not the old estimate.`;
      invalidateTodayBriefCache(userId);
    } catch (e) {
      logLines.push(`Couldn't update fiber: ${e instanceof Error ? e.message : e}`);
    }
    return { logLines, metadata };
  }

  const actionsSoFar = metadata.actions as string[];
  if (!actionsSoFar.length) {
    const dupIntent = input.chatHistory?.length
      ? inferDuplicateMealIntent(input.userMessage, input.chatHistory)
      : inferDuplicateMealIntent(input.userMessage, []);
    if (dupIntent) {
      return executeFoodDiaryActions(userId, date, {
        ...input,
        dedupe_meal_type: dupIntent.mealType,
      });
    }
    if (/wipe|start fresh|clear.*(diary|log)|messed up today/i.test(input.userMessage)) {
      return executeFoodDiaryActions(userId, date, {
        ...input,
        clear_day_meals: true,
      });
    }
    if (looksLikeDayTotalMessage(input.userMessage)) {
      const parsed = parseDayTotalsFromMessage(input.userMessage);
      if (parsed) {
        return executeFoodDiaryActions(userId, date, {
          ...input,
          apply_macro_day_total: true,
          macro_day_totals: parsed,
        });
      }
    }
  }

  return { logLines, metadata };
}

/** POST /food/log and chat agent — validate then write to DB. */
export async function logMealFromStructuredPayload(
  userId: string,
  date: string,
  payload: LogMealPayload,
  source: 'chat' | 'voice' | 'manual' = 'chat',
  fallbackMealType?: MealType,
  options?: { estimateAssumptions?: string[] }
) {
  const validation = await validateMealPayload(payload);
  const normalized = toNormalizedMealLog(validation.meal, fallbackMealType);
  const assumptions = [
    ...(options?.estimateAssumptions ?? []),
    ...(validation.validatorNotes.length
      ? validation.validatorNotes.map((n) => `Validator: ${n}`)
      : []),
    ...(validation.adjusted ? ['Macros adjusted by validation pass'] : []),
    ...(validation.validationSkipped ? [] : ['Passed LLM sanity check']),
  ];

  const result = await logMealFromLlmEstimate(
    userId,
    date,
    {
      description: normalized.description,
      mealType: normalized.mealType,
      caloriesKcal: normalized.caloriesKcal,
      proteinG: normalized.proteinG,
      carbsG: normalized.carbsG,
      fatG: normalized.fatG,
      fiberG: payload.fiber_g,
      confidence: normalized.confidence,
      assumptions: assumptions.length ? assumptions : undefined,
    },
    source
  );

  return {
    ...result,
    validation: {
      plausible: validation.plausible,
      adjusted: validation.adjusted,
      skipped: validation.validationSkipped,
    },
  };
}

export function parseChatFoodDiaryTurn(raw: Record<string, unknown>): ChatFoodDiaryTurn {
  const fiberRaw = raw.update_day_fiber_g;
  const fiber =
    fiberRaw != null && Number.isFinite(Number(fiberRaw)) ? Math.max(0, Math.round(Number(fiberRaw) * 10) / 10) : null;

  const dedupeRaw = raw.dedupe_meal_type;
  const dedupeType =
    typeof dedupeRaw === 'string' &&
    ['breakfast', 'lunch', 'dinner', 'snack'].includes(dedupeRaw.trim().toLowerCase())
      ? (dedupeRaw.trim().toLowerCase() as MealType)
      : null;

  return {
    log_meal: parseLogMealPayload(raw.log_meal),
    apply_macro_day_total: Boolean(raw.apply_macro_day_total),
    clear_day_meals: Boolean(raw.clear_day_meals),
    macro_day_totals: parseMacroDayTotalsPayload(raw.macro_day_totals),
    update_day_fiber_g: fiber,
    dedupe_meal_type: dedupeType,
  };
}
