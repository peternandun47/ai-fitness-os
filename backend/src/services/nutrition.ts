import { query, queryOne } from '../db/client';
import { getTodayState } from './ledger';
import { buildRecommendationInputFromState } from './wearable-coaching';
import { buildDailyRecommendation } from './recommendation-engine';
import { localDateInTimezone, localTimeInTimezone, toIsoDateString } from '../utils/dates';
import { getUserTimezone } from '../utils/athlete-date';
import {
  buildMacroProgress,
  buildNutritionDayScore,
  computeFiberEaten,
  estimateFiberG,
  estimateFiberGFromItemRows,
  macroTargetsFromCalories,
  type MacroProgress,
  type NutritionDayScore,
} from './nutrition-macro-status';
import { generateNutritionDayInsight, buildDeterministicNutritionInsight, type NutritionDayInsight } from './nutrition-insights-llm';
import { formatMealSummary } from './meal-display';

export type { MacroProgress, MacroStatus, NutritionDayScore } from './nutrition-macro-status';

export interface NutritionMealItem {
  id: string;
  displayName: string;
  quantityG: number;
  prepState: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  confidence: number | null;
  caloriesMin: number | null;
  caloriesMax: number | null;
}

export interface NutritionMeal {
  id: string;
  mealType: string;
  loggedAt: string;
  summary: string;
  rawInputText: string | null;
  source: string;
  confidence: number;
  assumptions: string[];
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  protein: number;
  proteinMin: number;
  proteinMax: number;
  fat: number;
  carbs: number;
  fiber: number | null;
  items: NutritionMealItem[];
}

export interface NutritionDaySummary {
  date: string;
  todayDate: string;
  isToday: boolean;
  dayType: string;
  targets: {
    caloriesKcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    fiberG: number;
    calorieRangeMin?: number;
    calorieRangeMax?: number;
    dayType: string;
    adjustmentReason?: string | null;
  };
  totals: {
    caloriesEaten: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinRemaining: number;
    fatEaten: number;
    fatRemaining: number;
    carbsEaten: number;
    carbsRemaining: number;
    fiberEaten: number;
    fiberRemaining: number;
    mealCount: number;
    avgConfidence: number | null;
  };
  macros: MacroProgress[];
  dayScore: NutritionDayScore;
  meals: NutritionMeal[];
  insight: NutritionDayInsight | null;
}

export interface NutritionHistoryDay {
  date: string;
  mealCount: number;
  caloriesEaten: number;
  proteinEaten: number;
  fatEaten: number;
  carbsEaten: number;
  fiberEaten: number;
  caloriesTarget: number;
  proteinTarget: number;
  proteinHit: boolean;
  caloriesRemaining: number;
}

export interface NutritionHistoryResponse {
  startDate: string;
  endDate: string;
  days: NutritionHistoryDay[];
  summary: {
    daysInRange: number;
    daysLogged: number;
    avgCaloriesEaten: number | null;
    avgProteinEaten: number | null;
    proteinHitRate: number;
    totalCaloriesEaten: number;
    totalProteinEaten: number;
  };
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseAssumptions(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseRange(raw: unknown): { min: number | null; max: number | null } {
  if (!raw || typeof raw !== 'object') return { min: null, max: null };
  const o = raw as Record<string, unknown>;
  return {
    min: o.min != null ? num(o.min) : null,
    max: o.max != null ? num(o.max) : null,
  };
}

function shiftDate(isoDate: string, deltaDays: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() + deltaDays);
  return d.toISOString().split('T')[0];
}

export async function getNutritionDay(
  userId: string,
  requestedDate?: string,
  options?: { aiInsight?: boolean }
): Promise<NutritionDaySummary> {
  const timezone = await getUserTimezone(userId);
  const now = new Date();
  const todayDate = localDateInTimezone(now, timezone);
  const date = requestedDate?.trim().slice(0, 10) || todayDate;
  const state = await getTodayState(userId, date);
  const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] };
  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);

  const mealRows = await query<{
    id: string;
    meal_type: string;
    logged_at: string;
    raw_input_text: string | null;
    source: string;
    confidence: number;
    assumptions_json: unknown;
    calories_best: number;
    calories_min: number;
    calories_max: number;
    protein_best: number;
    protein_min: number;
    protein_max: number;
    fat_best: number;
    carbs_best: number;
    fiber_best: number | null;
  }>(
    `SELECT m.id, m.meal_type, m.logged_at, m.raw_input_text, m.source, m.confidence, m.assumptions_json,
            m.calories_best, m.calories_min, m.calories_max, m.protein_best, m.protein_min, m.protein_max,
            m.fat_best, m.carbs_best, m.fiber_best
     FROM meals m
     JOIN daily_logs dl ON dl.id = m.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2
     ORDER BY m.logged_at ASC`,
    [userId, date]
  );

  const itemRows = mealRows.length
    ? await query<{
        id: string;
        meal_id: string;
        display_name: string;
        quantity: number;
        prep_state: string;
        calories_best: number;
        protein_best: number;
        fat_best: number;
        carbs_best: number;
        confidence: number | null;
        range_json: unknown;
      }>(
        `SELECT id, meal_id, display_name, quantity, prep_state, calories_best, protein_best, fat_best, carbs_best, confidence, range_json
         FROM meal_items
         WHERE meal_id = ANY($1::uuid[])
         ORDER BY created_at ASC`,
        [mealRows.map((m) => m.id)]
      )
    : [];

  const itemsByMeal = new Map<string, NutritionMealItem[]>();
  for (const item of itemRows) {
    const range = parseRange(item.range_json);
    const list = itemsByMeal.get(item.meal_id) ?? [];
    list.push({
      id: item.id,
      displayName: item.display_name,
      quantityG: Math.round(num(item.quantity) * 10) / 10,
      prepState: item.prep_state,
      calories: Math.round(num(item.calories_best)),
      protein: Math.round(num(item.protein_best) * 10) / 10,
      fat: Math.round(num(item.fat_best) * 10) / 10,
      carbs: Math.round(num(item.carbs_best) * 10) / 10,
      confidence: item.confidence != null ? Math.round(num(item.confidence) * 100) / 100 : null,
      caloriesMin: range.min,
      caloriesMax: range.max,
    });
    itemsByMeal.set(item.meal_id, list);
  }

  const meals: NutritionMeal[] = mealRows.map((m) => {
    const items = itemsByMeal.get(m.id) ?? [];
    return {
    id: m.id,
    mealType: m.meal_type,
    loggedAt: m.logged_at,
    summary: formatMealSummary(m.raw_input_text, items.map((i) => i.displayName)),
    rawInputText: m.raw_input_text,
    source: m.source,
    confidence: Math.round(num(m.confidence) * 100) / 100,
    assumptions: parseAssumptions(m.assumptions_json),
    calories: Math.round(num(m.calories_best)),
    caloriesMin: Math.round(num(m.calories_min)),
    caloriesMax: Math.round(num(m.calories_max)),
    protein: Math.round(num(m.protein_best) * 10) / 10,
    proteinMin: Math.round(num(m.protein_min) * 10) / 10,
    proteinMax: Math.round(num(m.protein_max) * 10) / 10,
    fat: Math.round(num(m.fat_best) * 10) / 10,
    carbs: Math.round(num(m.carbs_best) * 10) / 10,
    fiber: m.fiber_best != null ? Math.round(num(m.fiber_best) * 10) / 10 : null,
    items: items,
    };
  });

  const confidences = meals.map((m) => m.confidence).filter((c) => c > 0);
  const isToday = date === todayDate;
  const macroTargets = macroTargetsFromCalories(rec.targets.caloriesKcal, rec.targets.proteinG);
  const fiberEaten = computeFiberEaten(meals);
  const localTime = localTimeInTimezone(now, timezone);
  const hour = isToday && localTime != null ? Number(localTime.split(':')[0]) : 21;

  const macros = buildMacroProgress({
    caloriesEaten: rec.nutrition.caloriesEaten,
    caloriesTarget: rec.targets.caloriesKcal,
    proteinEaten: rec.nutrition.proteinEaten,
    proteinTarget: rec.targets.proteinG,
    fatEaten: rec.nutrition.fatEaten,
    carbsEaten: rec.nutrition.carbsEaten,
    fiberEaten,
    fatTarget: macroTargets.fatG,
    carbsTarget: macroTargets.carbsG,
    fiberTarget: macroTargets.fiberG,
    isToday,
    hour,
  });

  const dayScore = buildNutritionDayScore(macros, isToday);

  const insightInput = {
    isToday,
    hour,
    macros,
    dayScore,
    meals,
    targets: {
      caloriesKcal: rec.targets.caloriesKcal,
      proteinG: rec.targets.proteinG,
      fatG: macroTargets.fatG,
      carbsG: macroTargets.carbsG,
    },
  };

  const insight: NutritionDayInsight | null = options?.aiInsight
    ? await generateNutritionDayInsight(userId, date, insightInput)
    : buildDeterministicNutritionInsight({ macros, meals });

  return {
    date,
    todayDate,
    isToday,
    dayType: state.dailyLog?.day_type ?? rec.targets.dayType,
    targets: {
      caloriesKcal: rec.targets.caloriesKcal,
      proteinG: rec.targets.proteinG,
      fatG: macroTargets.fatG,
      carbsG: macroTargets.carbsG,
      fiberG: macroTargets.fiberG,
      calorieRangeMin: rec.targets.calorieRangeMin,
      calorieRangeMax: rec.targets.calorieRangeMax,
      dayType: rec.targets.dayType,
      adjustmentReason: rec.calorieAdjustmentReason ?? null,
    },
    totals: {
      caloriesEaten: rec.nutrition.caloriesEaten,
      caloriesRemaining: rec.nutrition.caloriesRemaining,
      proteinEaten: rec.nutrition.proteinEaten,
      proteinRemaining: rec.nutrition.proteinRemaining,
      fatEaten: rec.nutrition.fatEaten,
      fatRemaining: Math.max(0, Math.round((macroTargets.fatG - rec.nutrition.fatEaten) * 10) / 10),
      carbsEaten: rec.nutrition.carbsEaten,
      carbsRemaining: Math.max(0, Math.round((macroTargets.carbsG - rec.nutrition.carbsEaten) * 10) / 10),
      fiberEaten,
      fiberRemaining: Math.max(0, Math.round((macroTargets.fiberG - fiberEaten) * 10) / 10),
      mealCount: meals.length,
      avgConfidence: confidences.length
        ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 100) / 100
        : null,
    },
    macros,
    dayScore,
    meals,
    insight,
  };
}

export async function getNutritionHistory(
  userId: string,
  startDate: string,
  endDate: string
): Promise<NutritionHistoryResponse> {
  if (startDate > endDate) {
    return getNutritionHistory(userId, endDate, startDate);
  }

  const profile = await queryOne<{ base_calories_kcal: number; base_protein_g: number }>(
    'SELECT base_calories_kcal, base_protein_g FROM user_profile_constraints WHERE user_id = $1',
    [userId]
  );
  const defaultCalories = profile?.base_calories_kcal ?? 0;
  const defaultProtein = profile?.base_protein_g ?? 0;

  const rows = await query<{
    log_date: string;
    meal_count: number;
    calories: number;
    protein: number;
    fat: number;
    carbs: number;
    calories_target: number | null;
    protein_target: number | null;
  }>(
    `SELECT dl.log_date,
            COUNT(m.id)::int AS meal_count,
            COALESCE(SUM(m.calories_best), 0) AS calories,
            COALESCE(SUM(m.protein_best), 0) AS protein,
            COALESCE(SUM(m.fat_best), 0) AS fat,
            COALESCE(SUM(m.carbs_best), 0) AS carbs,
            MAX(pt.calories_kcal) AS calories_target,
            MAX(pt.protein_g) AS protein_target
     FROM daily_logs dl
     LEFT JOIN meals m ON m.daily_log_id = dl.id
     LEFT JOIN planned_targets pt ON pt.user_id = dl.user_id AND pt.effective_date = dl.log_date
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3
     GROUP BY dl.log_date
     ORDER BY dl.log_date DESC`,
    [userId, startDate, endDate]
  );

  const rowByDate = new Map(rows.map((r) => [toIsoDateString(r.log_date), r]));

  const itemRows = await query<{
    log_date: string;
    display_name: string;
    carbs: number;
  }>(
    `SELECT dl.log_date, mi.display_name, mi.carbs_best AS carbs
     FROM meal_items mi
     JOIN meals m ON m.id = mi.meal_id
     JOIN daily_logs dl ON dl.id = m.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3`,
    [userId, startDate, endDate]
  );

  const orphanMealRows = await query<{ log_date: string; carbs: number }>(
    `SELECT dl.log_date, m.carbs_best AS carbs
     FROM meals m
     JOIN daily_logs dl ON dl.id = m.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date <= $3
       AND NOT EXISTS (SELECT 1 FROM meal_items mi WHERE mi.meal_id = m.id)`,
    [userId, startDate, endDate]
  );

  const itemsByDate = new Map<string, { displayName: string; carbs: number }[]>();
  for (const row of itemRows) {
    const date = toIsoDateString(row.log_date);
    const list = itemsByDate.get(date) ?? [];
    list.push({ displayName: row.display_name, carbs: num(row.carbs) });
    itemsByDate.set(date, list);
  }

  const orphanCarbsByDate = new Map<string, { carbs: number }[]>();
  for (const row of orphanMealRows) {
    const date = toIsoDateString(row.log_date);
    const list = orphanCarbsByDate.get(date) ?? [];
    list.push({ carbs: num(row.carbs) });
    orphanCarbsByDate.set(date, list);
  }

  const days: NutritionHistoryDay[] = [];
  let cursor = endDate;
  while (cursor >= startDate) {
    const row = rowByDate.get(cursor);
    const caloriesTarget = row?.calories_target != null ? num(row.calories_target) : defaultCalories;
    const proteinTarget = row?.protein_target != null ? num(row.protein_target) : defaultProtein;
    const caloriesEaten = row ? Math.round(num(row.calories)) : 0;
    const proteinEaten = row ? Math.round(num(row.protein) * 10) / 10 : 0;
    const mealCount = row ? num(row.meal_count) : 0;

    days.push({
      date: cursor,
      mealCount,
      caloriesEaten,
      proteinEaten,
      fatEaten: row ? Math.round(num(row.fat) * 10) / 10 : 0,
      carbsEaten: row ? Math.round(num(row.carbs) * 10) / 10 : 0,
      fiberEaten:
        mealCount > 0
          ? estimateFiberGFromItemRows(
              itemsByDate.get(cursor) ?? [],
              orphanCarbsByDate.get(cursor) ?? []
            )
          : 0,
      caloriesTarget,
      proteinTarget,
      proteinHit: proteinTarget > 0 && proteinEaten >= proteinTarget * 0.9,
      caloriesRemaining: Math.max(0, Math.round(caloriesTarget - caloriesEaten)),
    });

    cursor = shiftDate(cursor, -1);
  }

  const loggedDays = days.filter((d) => d.mealCount > 0);
  const proteinHits = loggedDays.filter((d) => d.proteinHit).length;
  const totalCalories = loggedDays.reduce((s, d) => s + d.caloriesEaten, 0);
  const totalProtein = loggedDays.reduce((s, d) => s + d.proteinEaten, 0);

  return {
    startDate,
    endDate,
    days,
    summary: {
      daysInRange: days.length,
      daysLogged: loggedDays.length,
      avgCaloriesEaten: loggedDays.length ? Math.round(totalCalories / loggedDays.length) : null,
      avgProteinEaten: loggedDays.length ? Math.round((totalProtein / loggedDays.length) * 10) / 10 : null,
      proteinHitRate: loggedDays.length ? Math.round((proteinHits / loggedDays.length) * 100) : 0,
      totalCaloriesEaten: totalCalories,
      totalProteinEaten: Math.round(totalProtein * 10) / 10,
    },
  };
}

export function nutritionHistoryPresetDays(preset: '7d' | '30d'): { startDate: string; endDate: string } {
  const endDate = new Date().toISOString().split('T')[0];
  const days = preset === '30d' ? 29 : 6;
  return { startDate: shiftDate(endDate, -days), endDate };
}
