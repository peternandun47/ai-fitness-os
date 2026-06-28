import type { MealType, MacroRange } from './types';

/**
 * Canonical meal log payload — chat agent `log_meal`, POST /food/log `meal`, and meals row.
 * Field names are snake_case to match OpenAI structured output and API JSON.
 */
export interface LogMealPayload {
  description: string;
  meal_type: MealType | null;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number | null;
  fat_g: number | null;
  confidence?: number | null;
  fiber_g?: number | null;
}

/** Day-total replacement — chat agent `macro_day_totals`. */
export interface MacroDayTotalsPayload {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g?: number | null;
}

/** Food diary fields on each chat-agent turn. */
export interface ChatFoodDiaryTurn {
  log_meal: LogMealPayload | null;
  apply_macro_day_total: boolean;
  clear_day_meals: boolean;
  macro_day_totals: MacroDayTotalsPayload | null;
  update_day_fiber_g: number | null;
  /** Collapse duplicate logs for one meal slot (keeps best entry). */
  dedupe_meal_type: MealType | null;
}

/** Normalized shape written to the meals table. */
export interface NormalizedMealLog {
  description: string;
  mealType?: MealType;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: number;
}

const MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack']);

function roundMacro(n: number): number {
  return Math.max(0, Math.round(n * 10) / 10);
}

function roundKcal(n: number): number {
  return Math.max(0, Math.round(n));
}

function parseMealType(value: unknown): MealType | null {
  return typeof value === 'string' && MEAL_TYPES.has(value as MealType) ? (value as MealType) : null;
}

function parseOptionalMacro(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, roundMacro(n)) : null;
}

/** Validate LLM/API log_meal object. Returns null if not a loggable meal. */
export function parseLogMealPayload(raw: unknown): LogMealPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;

  const description = typeof o.description === 'string' ? o.description.trim() : '';
  if (!description) return null;

  const calories_kcal = Number(o.calories_kcal);
  if (!Number.isFinite(calories_kcal) || calories_kcal <= 0) return null;

  const protein_g = Number(o.protein_g);
  if (!Number.isFinite(protein_g) || protein_g < 0) return null;

  const confidenceRaw = o.confidence;
  const confidence =
    confidenceRaw == null
      ? null
      : Number.isFinite(Number(confidenceRaw))
        ? Math.min(1, Math.max(0.35, Number(confidenceRaw)))
        : null;

  return {
    description,
    meal_type: parseMealType(o.meal_type),
    calories_kcal: roundKcal(calories_kcal),
    protein_g: roundMacro(protein_g),
    carbs_g: parseOptionalMacro(o.carbs_g),
    fat_g: parseOptionalMacro(o.fat_g),
    confidence,
    fiber_g: parseOptionalMacro(o.fiber_g),
  };
}

/** Validate macro_day_totals for day-total write. */
export function parseMacroDayTotalsPayload(raw: unknown): MacroDayTotalsPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;

  const calories_kcal = Number(o.calories_kcal);
  if (!Number.isFinite(calories_kcal) || calories_kcal <= 0) return null;

  const protein_g = Number(o.protein_g);
  if (!Number.isFinite(protein_g) || protein_g < 0) return null;

  return {
    calories_kcal: roundKcal(calories_kcal),
    protein_g: roundMacro(protein_g),
    carbs_g: parseOptionalMacro(o.carbs_g),
    fat_g: parseOptionalMacro(o.fat_g),
    fiber_g: parseOptionalMacro(o.fiber_g),
  };
}

export function toNormalizedMealLog(
  payload: LogMealPayload,
  fallbackMealType?: MealType
): NormalizedMealLog {
  return {
    description: payload.description,
    mealType: payload.meal_type ?? fallbackMealType,
    caloriesKcal: payload.calories_kcal,
    proteinG: payload.protein_g,
    carbsG: payload.carbs_g ?? 0,
    fatG: payload.fat_g ?? 0,
    confidence: payload.confidence ?? 0.78,
  };
}

/** Example for prompts / API docs. */
export const LOG_MEAL_PAYLOAD_EXAMPLE: LogMealPayload = {
  description: 'breakfast: 3 boiled eggs, 50g raw poha, cucumber',
  meal_type: 'breakfast',
  calories_kcal: 420,
  protein_g: 22,
  carbs_g: 38,
  fat_g: 18,
  confidence: 0.8,
};

/** Day-total estimates for replaceDayMealsWithMacroEstimates. */
export interface ParsedMacroEstimates {
  calories?: MacroRange;
  protein?: MacroRange;
  carbs?: MacroRange;
  fat?: MacroRange;
  fiber?: MacroRange;
}

/** Map LLM macro_day_totals to ledger estimate shape (arithmetic only). */
export function macroEstimatesFromDayTotals(totals: MacroDayTotalsPayload): ParsedMacroEstimates {
  const point = (n: number): MacroRange => ({ best: n, min: n, max: n });
  return {
    calories: point(totals.calories_kcal),
    protein: point(totals.protein_g),
    ...(totals.carbs_g != null ? { carbs: point(totals.carbs_g) } : {}),
    ...(totals.fat_g != null ? { fat: point(totals.fat_g) } : {}),
    ...(totals.fiber_g != null ? { fiber: point(totals.fiber_g) } : {}),
  };
}
