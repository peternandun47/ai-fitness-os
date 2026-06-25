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
  logMealFromLlmEstimate,
  replaceDayMealsWithMacroEstimates,
} from './ledger';
import { validateMealPayload, validateMacroDayTotals } from './food-llm-validate';
import {
  buildPostFoodLogCoachMessage,
  foodDiaryActivityChip,
} from './post-food-log-coach';
import { invalidateTodayBriefCache } from './today-insights-llm';
import type { MealType } from '@ai-fitness-os/shared';

export interface FoodDiaryExecuteResult {
  logLines: string[];
  metadata: Record<string, unknown>;
}

export interface FoodDiaryExecuteInput extends ChatFoodDiaryTurn {
  userMessage: string;
}

/** Execute food diary writes from LLM structured fields only. */
export async function executeFoodDiaryActions(
  userId: string,
  date: string,
  input: FoodDiaryExecuteInput
): Promise<FoodDiaryExecuteResult> {
  const logLines: string[] = [];
  const metadata: Record<string, unknown> = { actions: [] as string[] };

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

  const mealPayload = parseLogMealPayload(input.log_meal);
  if (mealPayload) {
    try {
      const result = await logMealFromStructuredPayload(userId, date, mealPayload, 'chat');
      logLines.push(foodDiaryActivityChip('meal'));
      metadata.actions = [...(metadata.actions as string[]), 'log_meal'];
      metadata.mealId = result.mealId;
      metadata.totals = result.totals;
      metadata.mealValidation = result.validation;
      metadata.postFoodCoach = await buildPostFoodLogCoachMessage(userId, date, {
        totals: result.totals,
        kind: 'meal',
        userMessage: input.userMessage,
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
      totals = await validateMacroDayTotals(totals, input.userMessage);
      try {
        const estimates = macroEstimatesFromDayTotals(totals);
        const result = await replaceDayMealsWithMacroEstimates(userId, date, estimates);
        logLines.push(foodDiaryActivityChip('day_total'));
        metadata.actions = [...(metadata.actions as string[]), 'macro_day_total'];
        metadata.macroFinalize = true;
        metadata.mealId = result.mealId;
        metadata.totals = result.totals;
        metadata.postFoodCoach = await buildPostFoodLogCoachMessage(userId, date, {
          totals: result.totals,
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

  return { logLines, metadata };
}

/** POST /food/log and chat agent — validate then write to DB. */
export async function logMealFromStructuredPayload(
  userId: string,
  date: string,
  payload: LogMealPayload,
  source: 'chat' | 'voice' | 'manual' = 'chat',
  fallbackMealType?: MealType
) {
  const validation = await validateMealPayload(payload);
  const normalized = toNormalizedMealLog(validation.meal, fallbackMealType);
  const assumptions = [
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
  return {
    log_meal: parseLogMealPayload(raw.log_meal),
    apply_macro_day_total: Boolean(raw.apply_macro_day_total),
    clear_day_meals: Boolean(raw.clear_day_meals),
    macro_day_totals: parseMacroDayTotalsPayload(raw.macro_day_totals),
  };
}
