import type { WeeklyMetrics } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import {
  sevenDayAverage,
  weeklyCalorieAverage,
  proteinHitRate,
  recompPhaseSignal,
} from './calculations';
import { generateWeeklyReviewNarrative, generateDeterministicWeeklyReview } from './coach';
import { syncWeeklyThreadFromReview } from './coach-memory';
import { getWearableWeek, buildWearableTrainingStats } from './wearable-coaching';
import { invalidateTodayBriefCache } from './today-insights-llm';

export async function aggregateWeeklyMetrics(
  userId: string,
  weekStart: Date
): Promise<WeeklyMetrics> {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const weights = await query<{ weight_kg: number; logged_at: string }>(
    `SELECT weight_kg, logged_at FROM bodyweight_logs
     WHERE user_id = $1 AND logged_at >= $2 AND logged_at < $3
     ORDER BY logged_at ASC`,
    [userId, weekStart.toISOString(), weekEnd.toISOString()]
  );

  const firstHalf = weights.filter((_, i) => i < weights.length / 2).map((w) => Number(w.weight_kg));
  const secondHalf = weights.filter((_, i) => i >= weights.length / 2).map((w) => Number(w.weight_kg));

  const weightStart7dAvg = sevenDayAverage(firstHalf);
  const weightEnd7dAvg = sevenDayAverage(secondHalf.length ? secondHalf : weights.map((w) => Number(w.weight_kg)));
  const weightDeltaKg =
    weightStart7dAvg != null && weightEnd7dAvg != null
      ? Math.round((weightEnd7dAvg - weightStart7dAvg) * 100) / 100
      : null;

  const dailyCals = await query<{ log_date: string; calories: number; protein: number; protein_target: number }>(
    `SELECT dl.log_date,
            COALESCE(SUM(m.calories_best), 0) as calories,
            COALESCE(SUM(m.protein_best), 0) as protein,
            COALESCE(pt.protein_g, upc.base_protein_g, 0) as protein_target
     FROM daily_logs dl
     LEFT JOIN meals m ON m.daily_log_id = dl.id
     LEFT JOIN planned_targets pt ON pt.user_id = dl.user_id AND pt.effective_date = dl.log_date
     LEFT JOIN user_profile_constraints upc ON upc.user_id = dl.user_id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date < $3
     GROUP BY dl.log_date, pt.protein_g, upc.base_protein_g`,
    [userId, weekStart.toISOString().split('T')[0], weekEnd.toISOString().split('T')[0]]
  );

  const calorieValues = dailyCals.map((d) => Number(d.calories));
  const weeklyCalorieAvg = weeklyCalorieAverage(calorieValues);

  const profile = await queryOne<{ base_calories_kcal: number }>(
    'SELECT base_calories_kcal FROM user_profile_constraints WHERE user_id = $1',
    [userId]
  );
  const calorieTargetAvg = profile?.base_calories_kcal ?? 0;

  const proteinHitDays = dailyCals.filter((d) => Number(d.protein) >= Number(d.protein_target) * 0.9).length;
  const hitRate = proteinHitRate(proteinHitDays, dailyCals.length || 7);

  const workouts = await query<{ muscle_groups_json: Record<string, number> }>(
    `SELECT muscle_groups_json FROM workouts
     WHERE user_id = $1 AND started_at >= $2 AND started_at < $3`,
    [userId, weekStart.toISOString(), weekEnd.toISOString()]
  );

  const trainingVolumeByMuscle: Record<string, number> = {};
  for (const w of workouts) {
    const mg = w.muscle_groups_json || {};
    for (const [k, v] of Object.entries(mg)) {
      trainingVolumeByMuscle[k] = (trainingVolumeByMuscle[k] || 0) + Number(v);
    }
  }

  const soreness = await query<{ muscle_group: string; soreness_0_10: number }>(
    `SELECT muscle_group, AVG(soreness_0_10) as soreness_0_10
     FROM soreness_logs sl
     JOIN daily_logs dl ON dl.id = sl.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date >= $2 AND dl.log_date < $3
     GROUP BY muscle_group`,
    [userId, weekStart.toISOString().split('T')[0], weekEnd.toISOString().split('T')[0]]
  );

  const sorenessTrend: Record<string, number> = {};
  for (const s of soreness) {
    sorenessTrend[s.muscle_group] = Math.round(Number(s.soreness_0_10) * 10) / 10;
  }

  const weekEndStr = new Date(weekEnd);
  weekEndStr.setDate(weekEndStr.getDate() - 1);
  const whoopWeek = await getWearableWeek(userId, weekEndStr.toISOString().split('T')[0], 7);
  const whoopStats = buildWearableTrainingStats(whoopWeek, weekEndStr.toISOString().split('T')[0]);
  const recoveries = whoopWeek.map((d) => d.recoveryScore).filter((s): s is number => s != null);
  const sleepHours = whoopWeek
    .map((d) => (d.sleepMin != null ? d.sleepMin / 60 : null))
    .filter((s): s is number => s != null);

  return {
    weekStartDate: weekStart.toISOString().split('T')[0],
    weightStart7dAvg,
    weightEnd7dAvg,
    weightDeltaKg,
    weeklyCalorieAvg,
    calorieTargetAvg,
    proteinHitDays,
    proteinHitRate: hitRate,
    trainingVolumeByMuscle,
    sorenessTrend,
    strengthTrends: {},
    whoopRecoveryAvg: recoveries.length
      ? Math.round(recoveries.reduce((a, b) => a + b, 0) / recoveries.length)
      : null,
    whoopStrainAvg: whoopStats.weeklyStrainAvg,
    whoopSleepHoursAvg: whoopStats.weeklySleepHoursAvg,
    whoopHardSessionDays: whoopStats.weeklyHardSessions,
  };
}

async function loadStoredWeeklyReview(
  userId: string,
  weekStartDate: string
): Promise<{
  id: string;
  narrative: {
    summary: string;
    wins: string[];
    leaks: string[];
    adjustment: string;
    proposedCalorieChange: number;
  };
} | null> {
  const row = await queryOne<{
    id: string;
    summary_text: string;
    adjustments_json: {
      proposedCalorieChange?: number;
      wins?: string[];
      leaks?: string[];
      adjustment?: string;
    } | null;
  }>(
    `SELECT id, summary_text, adjustments_json FROM weekly_reviews
     WHERE user_id = $1 AND week_start_date = $2`,
    [userId, weekStartDate]
  );
  if (!row) return null;

  const adj = row.adjustments_json ?? {};
  return {
    id: row.id,
    narrative: {
      summary: row.summary_text,
      wins: adj.wins ?? [],
      leaks: adj.leaks ?? [],
      adjustment: adj.adjustment ?? '',
      proposedCalorieChange: adj.proposedCalorieChange ?? 0,
    },
  };
}

export async function generateWeeklyReview(
  userId: string,
  weekStart?: Date,
  options?: { narratives?: boolean }
) {
  const start = weekStart ?? getWeekStart(new Date());
  const metrics = await aggregateWeeklyMetrics(userId, start);

  const phaseSignal = recompPhaseSignal({
    weightDeltaKg: metrics.weightDeltaKg,
    strengthMaintained: true,
    waistDeltaCm: null,
    proteinHitRate: metrics.proteinHitRate,
  });

  const metricsJson = { ...metrics, phaseSignal };

  const narratives = options?.narratives === true;
  if (!narratives) {
    const stored = await loadStoredWeeklyReview(userId, metrics.weekStartDate);
    if (stored) {
      return { id: stored.id, metrics: metricsJson, narrative: stored.narrative };
    }
    return {
      metrics: metricsJson,
      narrative: generateDeterministicWeeklyReview(metricsJson),
    };
  }

  const narrative = await generateWeeklyReviewNarrative(metricsJson, userId);

  const existing = await queryOne<{ id: string }>(
    'SELECT id FROM weekly_reviews WHERE user_id = $1 AND week_start_date = $2',
    [userId, metrics.weekStartDate]
  );

  let reviewId: string | undefined;

  if (existing) {
    await query(
      `UPDATE weekly_reviews SET metrics_json = $1, summary_text = $2, adjustments_json = $3 WHERE id = $4`,
      [
        JSON.stringify(metricsJson),
        narrative.summary,
        JSON.stringify({
          proposedCalorieChange: narrative.proposedCalorieChange,
          wins: narrative.wins,
          leaks: narrative.leaks,
          adjustment: narrative.adjustment,
        }),
        existing.id,
      ]
    );
    reviewId = existing.id;
  } else {
    const inserted = await query<{ id: string }>(
      `INSERT INTO weekly_reviews (user_id, week_start_date, metrics_json, summary_text, adjustments_json)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        userId,
        metrics.weekStartDate,
        JSON.stringify(metricsJson),
        narrative.summary,
        JSON.stringify({
          proposedCalorieChange: narrative.proposedCalorieChange,
          wins: narrative.wins,
          leaks: narrative.leaks,
          adjustment: narrative.adjustment,
        }),
      ]
    );
    reviewId = inserted[0]?.id;
  }

  await syncWeeklyThreadFromReview(userId, metrics.weekStartDate, narrative);

  return { id: reviewId, metrics: metricsJson, narrative };
}

export async function approveWeeklyAdjustments(
  userId: string,
  weekStartDate: string,
  calorieChange: number
) {
  const profile = await queryOne<{ base_calories_kcal: number }>(
    'SELECT base_calories_kcal FROM user_profile_constraints WHERE user_id = $1',
    [userId]
  );
  if (!profile?.base_calories_kcal) {
    throw new Error('Complete onboarding before applying calorie adjustments');
  }
  const newCalories = profile.base_calories_kcal + calorieChange;

  await query(
    'UPDATE user_profile_constraints SET base_calories_kcal = $1, updated_at = NOW() WHERE user_id = $2',
    [newCalories, userId]
  );

  const today = new Date().toISOString().split('T')[0];
  await query(
    `INSERT INTO planned_targets (user_id, effective_date, day_type, calories_kcal, protein_g, source, reason)
     VALUES ($1, $2, 'rest', $3, (SELECT base_protein_g FROM user_profile_constraints WHERE user_id = $1), 'weekly_review', 'Approved weekly adjustment')
     ON CONFLICT (user_id, effective_date, day_type) DO UPDATE SET calories_kcal = $3, source = 'weekly_review'`,
    [userId, today, newCalories]
  );

  await query(
    'UPDATE weekly_reviews SET approved_at = NOW() WHERE user_id = $1 AND week_start_date = $2',
    [userId, weekStartDate]
  );

  invalidateTodayBriefCache(userId);

  return { newCalories };
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}
