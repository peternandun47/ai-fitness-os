import { randomBytes } from 'node:crypto';
import type { MealType, ParsedMacroEstimates } from '@apex/shared';
import { query, queryOne, withTransaction } from '../db/client';
import { clearDayMeals, dedupeMealsByType, lockDiaryDay, replaceDayMealsWithMacroEstimates } from './ledger';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { invalidateAthleteContextCache } from './athlete-context-cache';
import { buildPostFoodLogCoachMessage } from './post-food-log-coach';

type DiaryChange =
  | { kind: 'clear' }
  | { kind: 'replace'; estimates: ParsedMacroEstimates }
  | { kind: 'dedupe'; mealType: MealType };

async function snapshot(userId: string, date: string) {
  const day = await lockDiaryDay(userId, date);
  return query<{ id: string; updated_at: string; meal_type: MealType }>(
    `SELECT id, updated_at::text, meal_type FROM meals WHERE daily_log_id = $1 ORDER BY id`,
    [day.id]
  );
}

export async function proposeDiaryChange(userId: string, date: string, change: DiaryChange) {
  return withTransaction(async () => {
    await query('DELETE FROM pending_diary_changes WHERE user_id = $1 AND expires_at <= NOW()', [userId]);
    const meals = await snapshot(userId, date);
    const count = change.kind === 'dedupe'
      ? meals.filter((meal) => meal.meal_type === change.mealType).length
      : meals.length;
    if (change.kind === 'clear' && count === 0) return `Your diary for ${date} is already empty.`;
    if (change.kind === 'dedupe' && count < 2) {
      return `There are fewer than two ${change.mealType} entries for ${date}.`;
    }

    const code = randomBytes(8).toString('hex');
    await query(
      `INSERT INTO pending_diary_changes (user_id, code, log_date, meal_snapshot, change_json)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, code, date, JSON.stringify(meals), JSON.stringify(change)]
    );

    let description = `Delete all ${count} meal entries for ${date}?`;
    if (change.kind === 'dedupe') {
      description = `Keep one of the ${count} ${change.mealType} entries for ${date} and delete the rest?`;
    } else if (change.kind === 'replace') {
      const { calories, protein, carbs, fat, fiber } = change.estimates;
      if (!calories) throw new Error('A calorie total is required to replace meals.');
      const nutrients = [
        [protein, 'g protein'],
        [carbs, 'g carbs'],
        [fat, 'g fat'],
        [fiber, 'g fiber'],
      ] as const;
      const totals = [`${Math.round((calories.min + calories.max) / 2)} kcal`];
      for (const [range, unit] of nutrients) {
        if (range) totals.push(`${Math.round((range.min + range.max) / 2)} ${unit}`);
      }
      description = `Replace ${count} meal entries for ${date} with one daily total of ${totals.join(', ')}?`;
    }
    return `${description} Reply **confirm diary ${code}** within 15 minutes to apply the change.`;
  });
}

export async function confirmDiaryChange(userId: string, message: string) {
  const match = /^confirm diary ([0-9a-f]{16})$/i.exec(message.trim());
  if (!match) return null;
  return withTransaction(async () => {
    const pending = await queryOne<{ log_date: string; meal_snapshot: Array<{ id: string; updated_at: string }>; change_json: DiaryChange }>(
      `DELETE FROM pending_diary_changes WHERE user_id = $1 AND code = $2 AND expires_at > NOW()
       RETURNING log_date::text AS log_date, meal_snapshot, change_json`,
      [userId, match[1].toLowerCase()]
    );
    if (!pending) return { response: 'That diary confirmation has expired or was already used.', metadata: { actions: [] } };

    const date = pending.log_date;
    const meals = await snapshot(userId, date);
    const unchanged = meals.length === pending.meal_snapshot.length && meals.every((meal, index) =>
      meal.id === pending.meal_snapshot[index].id && meal.updated_at === pending.meal_snapshot[index].updated_at
    );
    if (!unchanged) {
      return { response: 'Your diary changed since the preview. Ask again to review the updated entries.', metadata: { actions: [] } };
    }

    const change = pending.change_json;
    invalidateTodayBriefCache(userId, date);
    invalidateAthleteContextCache(userId, date);
    if (change.kind === 'clear') {
      const result = await clearDayMeals(userId, date);
      return { response: `Cleared ${result.clearedCount} meal entries for ${date}.`, metadata: { actions: ['clear_day_meals'] } };
    }
    if (change.kind === 'dedupe') {
      const result = await dedupeMealsByType(userId, date, change.mealType);
      return { response: `Removed ${result.removedCount} ${change.mealType} entries for ${date}.`, metadata: { actions: ['dedupe_meal'] } };
    }
    const result = await replaceDayMealsWithMacroEstimates(userId, date, change.estimates);
    const coaching = await withTransaction(() => buildPostFoodLogCoachMessage(userId, date, {
      kind: 'day_total',
      totals: result.totals,
    })).catch(() => '');
    return {
      response: coaching || `Saved the daily total for ${date} at ${result.totals.caloriesBest} kcal.`,
      metadata: { actions: ['macro_day_total'], mealId: result.mealId, totals: result.totals },
    };
  });
}
