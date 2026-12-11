import type { MealType } from '@apex/shared';
import { query, queryOne, withTransaction } from '../db/client';
import { lockDiaryDay, mealEstimateTotals, prepareMealEstimate, proteinEstimateRange } from './ledger';
import { mealInputForStorage } from './meal-display';
import { getNutritionDay } from './nutrition';
import { invalidateTodayBriefCache } from './today-insights-llm';

export class MealReceiptError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function findMeal(userId: string, mealId: string) {
  if (!UUID.test(mealId)) throw new MealReceiptError('Meal not found.', 404);
  const meal = await queryOne<{ date: string; meal_type: MealType; revision: string; itemized: boolean }>(
    `SELECT d.log_date::text AS date, m.meal_type, extract(epoch from m.updated_at)::text AS revision,
            EXISTS (SELECT 1 FROM meal_items i WHERE i.meal_id = m.id) AS itemized
     FROM meals m JOIN daily_logs d ON d.id = m.daily_log_id
     WHERE m.user_id = $1 AND d.user_id = $1 AND m.id = $2`,
    [userId, mealId]
  );
  if (!meal) throw new MealReceiptError('Meal not found in your diary.', 404);
  return meal;
}

export async function getMealReceipt(userId: string, mealId: string) {
  return withTransaction(async () => {
    const entry = await findMeal(userId, mealId);
    await lockDiaryDay(userId, entry.date);
    return readReceipt(userId, mealId);
  });
}

async function readReceipt(userId: string, mealId: string) {
  const entry = await findMeal(userId, mealId);
  const day = await getNutritionDay(userId, entry.date);
  const meal = day.meals.find((candidate) => candidate.id === mealId);
  if (!meal) throw new MealReceiptError('Meal not found in your diary.', 404);
  return {
    meal,
    date: day.date,
    revision: entry.revision,
    canCorrectPortion: !entry.itemized,
    totals: day.totals,
    targets: { caloriesKcal: day.targets.caloriesKcal, proteinG: day.targets.proteinG },
  };
}

export async function correctMealPortion(userId: string, mealId: string, input: unknown) {
  const patch = input as { description?: unknown; revision?: unknown } | null;
  const description = typeof patch?.description === 'string' ? patch.description.trim() : '';
  const revision = patch?.revision;
  if (!description || description.length > 2000 || typeof revision !== 'string' || !/^\d{1,16}(\.\d{1,6})?$/.test(revision)) {
    throw new MealReceiptError('Enter the full meal with the corrected portions.', 400);
  }

  const original = await findMeal(userId, mealId);
  if (original.revision !== revision) throw new MealReceiptError('This meal changed. Reload it before saving another correction.', 409);
  if (original.itemized) throw new MealReceiptError('This saved meal has item-level records and cannot be re-estimated as a single meal.', 409);
  const { meal, needsClarification } = await prepareMealEstimate(description, original.meal_type);
  if (needsClarification.length) throw new MealReceiptError(needsClarification.join(' '), 422);
  const totals = mealEstimateTotals(meal);
  const protein = proteinEstimateRange(totals.proteinBest);

  const receipt = await withTransaction(async () => {
    await lockDiaryDay(userId, original.date);
    const updated = await query(
      `UPDATE meals SET raw_input_text = $3, confidence = $4, assumptions_json = $5,
         calories_best = $6, calories_min = $7, calories_max = $8,
         protein_best = $9, protein_min = $10, protein_max = $11,
         fat_best = $12, carbs_best = $13
       WHERE user_id = $1 AND id = $2 AND extract(epoch from updated_at)::text = $14
         AND NOT EXISTS (SELECT 1 FROM meal_items WHERE meal_id = $2)
       RETURNING id`,
      [
        userId, mealId, mealInputForStorage(description, []), totals.confidence,
        JSON.stringify(totals.assumptions), totals.caloriesBest, totals.caloriesMin,
        totals.caloriesMax, totals.proteinBest, protein.min, protein.max,
        totals.fatBest, totals.carbsBest, revision,
      ]
    );
    if (!updated.length) throw new MealReceiptError('This meal changed. Reload it before saving another correction.', 409);
    return readReceipt(userId, mealId);
  });
  invalidateTodayBriefCache(userId, original.date);
  return receipt;
}
