import { query } from '../db/client';
import { getTodayState } from './ledger';
import { buildDailyRecommendation } from './recommendation-engine';
import { buildRecommendationInputFromState } from './wearable-coaching';

export async function buildPostManualBurnCoachMessage(
  userId: string,
  date: string,
  input: { caloriesKcal: number; label: string }
): Promise<string> {
  const state = await getTodayState(userId, date);
  const profile =
    state.profile ?? {
      base_calories_kcal: 0,
      base_protein_g: 0,
      leg_day_calorie_bump: 0,
      sports: [] as string[],
    };
  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);

  const rows = await query<{ estimated_calories_kcal: number | null }>(
    `SELECT w.estimated_calories_kcal FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2`,
    [userId, date]
  );
  const activityTotal = rows.reduce((sum, row) => sum + (row.estimated_calories_kcal ?? 0), 0);

  const lines = [
    `Added ~${input.caloriesKcal} kcal from ${input.label} to today's activity burn (no WHOOP on that session).`,
  ];

  if (activityTotal > 0) {
    lines.push(`Manual activity calories logged today: ~${activityTotal} kcal.`);
  }

  if (rec.nutrition.caloriesRemaining > 0) {
    lines.push(
      `Food side unchanged: you've still got ~${Math.round(rec.nutrition.caloriesRemaining)} kcal and ~${Math.round(rec.nutrition.proteinRemaining)}g protein left in the eat budget.`
    );
  }

  return lines.join(' ');
}

export function manualBurnActivityChip(): string {
  return 'Activity burn saved';
}
