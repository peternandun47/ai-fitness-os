import { parseLogMealPayload, type MealType } from '@ai-fitness-os/shared';
import { MEAL_ESTIMATE_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { MEAL_ESTIMATE_SYSTEM_PROMPT } from '../prompts';
import { isLlmConfigured, llmMealEstimateModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface MealEstimate {
  description: string;
  mealType?: MealType;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: number;
  assumptions: string[];
  needsClarification: string[];
}

const MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack']);

function normalizeMealType(value: string | null | undefined, fallback?: MealType): MealType | undefined {
  if (value && MEAL_TYPES.has(value as MealType)) return value as MealType;
  return fallback;
}

/** LLM macro estimate from natural-language meal text (no food catalog). */
export async function estimateMealFromText(
  text: string,
  defaultMealType?: MealType
): Promise<MealEstimate> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Empty meal description');
  }

  if (!isLlmConfigured()) {
    throw new Error('OpenAI API key required for meal logging');
  }

  try {
    const response = await openai.chat.completions.create({
      model: llmMealEstimateModel(),
      messages: [
        { role: 'system', content: MEAL_ESTIMATE_SYSTEM_PROMPT },
        { role: 'user', content: trimmed },
      ],
      response_format: jsonSchemaResponseFormat(MEAL_ESTIMATE_SCHEMA, 'meal-estimate'),
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty meal estimate response');

    const parsed = JSON.parse(content) as {
      description: string;
      meal_type: string | null;
      calories_kcal: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
      confidence: number;
      assumptions: string[];
      needs_clarification: string[];
    };

    const payload = parseLogMealPayload({
      description: parsed.description,
      meal_type: parsed.meal_type,
      calories_kcal: parsed.calories_kcal,
      protein_g: parsed.protein_g,
      carbs_g: parsed.carbs_g,
      fat_g: parsed.fat_g,
      confidence: parsed.confidence,
    });
    if (!payload) throw new Error('Invalid meal estimate from LLM');

    return {
      description: payload.description,
      mealType: normalizeMealType(payload.meal_type, defaultMealType),
      caloriesKcal: payload.calories_kcal,
      proteinG: payload.protein_g,
      carbsG: payload.carbs_g ?? 0,
      fatG: payload.fat_g ?? 0,
      confidence: payload.confidence ?? 0.78,
      assumptions: parsed.assumptions ?? [],
      needsClarification: parsed.needs_clarification ?? [],
    };
  } catch (err) {
    logLlmError('meal-estimate', err);
    throw err instanceof Error ? err : new Error('Meal estimate failed');
  }
}
