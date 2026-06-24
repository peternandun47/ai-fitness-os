import {
  parseLogMealPayload,
  type LogMealPayload,
  type MacroDayTotalsPayload,
} from '@ai-fitness-os/shared';
import { MEAL_VALIDATE_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { MEAL_VALIDATE_SYSTEM_PROMPT } from '../prompts';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface MealValidationOutcome {
  meal: LogMealPayload;
  plausible: boolean;
  adjusted: boolean;
  validatorNotes: string[];
  validationSkipped: boolean;
}

export function isMealValidationEnabled(): boolean {
  if (!isLlmConfigured()) return false;
  const flag = process.env.MEAL_VALIDATION_ENABLED?.trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off') return false;
  return true;
}

function validationModel(): string {
  return process.env.MEAL_VALIDATION_MODEL?.trim() || llmModel();
}

type ValidatorRaw = {
  plausible: boolean;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence: number;
  issues: string[];
  adjusted: boolean;
};

/** Merge validator LLM output into a loggable meal payload. */
export function applyMealValidation(
  original: LogMealPayload,
  raw: ValidatorRaw
): MealValidationOutcome {
  const candidate = parseLogMealPayload({
    description: original.description,
    meal_type: original.meal_type,
    calories_kcal: raw.calories_kcal,
    protein_g: raw.protein_g,
    carbs_g: raw.carbs_g,
    fat_g: raw.fat_g,
    confidence: raw.confidence,
  });

  const meal = candidate ?? original;
  const issues = (raw.issues ?? []).filter(Boolean);
  let confidence = meal.confidence ?? original.confidence ?? 0.78;

  if (!raw.plausible) {
    confidence = Math.min(confidence, 0.62);
  }
  if (raw.adjusted) {
    confidence = Math.min(confidence, 0.72);
  }

  return {
    meal: { ...meal, confidence },
    plausible: raw.plausible,
    adjusted: raw.adjusted,
    validatorNotes: issues,
    validationSkipped: false,
  };
}

/** Second LLM pass — sanity-check proposed meal macros before DB write. */
export async function validateMealPayload(
  proposed: LogMealPayload
): Promise<MealValidationOutcome> {
  if (!isMealValidationEnabled()) {
    return {
      meal: proposed,
      plausible: true,
      adjusted: false,
      validatorNotes: [],
      validationSkipped: true,
    };
  }

  const userContent = JSON.stringify(
    {
      description: proposed.description,
      meal_type: proposed.meal_type,
      proposed: {
        calories_kcal: proposed.calories_kcal,
        protein_g: proposed.protein_g,
        carbs_g: proposed.carbs_g,
        fat_g: proposed.fat_g,
        confidence: proposed.confidence,
      },
    },
    null,
    2
  );

  try {
    const response = await openai.chat.completions.create({
      model: validationModel(),
      messages: [
        { role: 'system', content: MEAL_VALIDATE_SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
      response_format: jsonSchemaResponseFormat(MEAL_VALIDATE_SCHEMA, 'meal-validate'),
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty validation response');

    const raw = JSON.parse(content) as ValidatorRaw;
    return applyMealValidation(proposed, raw);
  } catch (err) {
    logLlmError('meal-validate', err);
    return {
      meal: proposed,
      plausible: true,
      adjusted: false,
      validatorNotes: [],
      validationSkipped: true,
    };
  }
}

/** Validate day-total macros (same validator, description from context). */
export async function validateMacroDayTotals(
  proposed: MacroDayTotalsPayload,
  context?: string
): Promise<MacroDayTotalsPayload> {
  if (!isMealValidationEnabled()) return proposed;

  const asMeal: LogMealPayload = {
    description: context?.trim() || 'Day total',
    meal_type: null,
    calories_kcal: proposed.calories_kcal,
    protein_g: proposed.protein_g,
    carbs_g: proposed.carbs_g,
    fat_g: proposed.fat_g,
    confidence: 0.82,
  };

  const outcome = await validateMealPayload(asMeal);
  return {
    calories_kcal: outcome.meal.calories_kcal,
    protein_g: outcome.meal.protein_g,
    carbs_g: outcome.meal.carbs_g,
    fat_g: outcome.meal.fat_g,
  };
}
