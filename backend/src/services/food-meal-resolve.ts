import type { LogMealPayload, MealType } from '@ai-fitness-os/shared';
import { estimateMealFromText, type MealEstimate } from './food-llm-estimate';
import { composeMealLogThreadText } from './meal-log-thread';
import type { ChatMessageRow } from './ui-context';

/** Merge dedicated estimate pass into action-extracted meal payload. */
export function mergeEstimateIntoPayload(
  actionPayload: LogMealPayload,
  estimate: MealEstimate
): LogMealPayload {
  return {
    description: estimate.description || actionPayload.description,
    meal_type: estimate.mealType ?? actionPayload.meal_type,
    calories_kcal: estimate.caloriesKcal,
    protein_g: estimate.proteinG,
    carbs_g: estimate.carbsG,
    fat_g: estimate.fatG,
    fiber_g: actionPayload.fiber_g,
    confidence: estimate.confidence,
  };
}

export type ChatMealResolveResult = {
  status: 'ok';
  payload: LogMealPayload;
  assumptions: string[];
  confidence: number;
  openQuestions: string[];
};

export interface ResolveChatMealOptions {
  chatHistory?: ChatMessageRow[];
  /** After the athlete answered clarification — always save, never block. */
  forceSave?: boolean;
}

/** Re-estimate chat meal macros from thread + current message (not action LLM numbers). */
export async function resolveChatMealPayload(
  userMessage: string,
  actionPayload: LogMealPayload,
  options?: ResolveChatMealOptions
): Promise<ChatMealResolveResult> {
  const history = options?.chatHistory ?? [];
  const text =
    composeMealLogThreadText(history, userMessage.trim() || actionPayload.description) ||
    actionPayload.description;
  const fallbackType = (actionPayload.meal_type as MealType | null) ?? undefined;
  const estimate = await estimateMealFromText(text, fallbackType);
  const openQuestions = estimate.needsClarification.filter((q) => q.trim().length > 0);
  const assumptions = [
    ...estimate.assumptions,
    ...openQuestions.map((q) => `Assumed mid-range because: ${q}`),
  ];

  return {
    status: 'ok',
    payload: mergeEstimateIntoPayload(actionPayload, estimate),
    assumptions,
    confidence: estimate.confidence,
    openQuestions: options?.forceSave ? [] : openQuestions,
  };
}
