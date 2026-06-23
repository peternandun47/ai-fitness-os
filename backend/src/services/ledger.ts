import { query, queryOne } from '../db/client';
import { parseFoodText, resolveFoodItems, aggregateMealTotals } from './food-parser';
import { parseWorkoutText, enrichWorkoutSession, compareProgression, compareExerciseProgression } from './workout-parser';
import { getPreviousWorkoutSession } from './workout-progression';
import { parseSorenessText } from './soreness-parser';
import { linkLoggedWorkoutToWearables, parseDurationMinFromText } from './activity-wearable-sync';
import type { DayType, MealType } from '@ai-fitness-os/shared';

export async function getOrCreateDailyLog(userId: string, date: string) {
  let log = await queryOne<{ id: string }>(
    'SELECT id FROM daily_logs WHERE user_id = $1 AND log_date = $2',
    [userId, date]
  );
  if (!log) {
    const inserted = await query<{ id: string }>(
      `INSERT INTO daily_logs (user_id, log_date) VALUES ($1, $2) RETURNING id`,
      [userId, date]
    );
    log = inserted[0];
  }
  return log!;
}

export async function logMealFromText(
  userId: string,
  text: string,
  mealType: MealType = 'lunch',
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  const today = new Date().toISOString().split('T')[0];
  const dailyLog = await getOrCreateDailyLog(userId, today);

  const profile = await queryOne<{ typical_oil_usage: string }>(
    'SELECT typical_oil_usage FROM user_profile_constraints WHERE user_id = $1',
    [userId]
  );

  const parsed = await parseFoodText(text, userId);
  const resolved = await resolveFoodItems(
    parsed.items,
    userId,
    (profile?.typical_oil_usage as 'low' | 'medium' | 'high') ?? 'medium'
  );
  const totals = aggregateMealTotals(resolved);

  const meal = await query<{ id: string }>(
    `INSERT INTO meals
      (user_id, daily_log_id, meal_type, raw_input_text, source, confidence, assumptions_json,
       calories_best, calories_min, calories_max, protein_best, protein_min, protein_max, fat_best, carbs_best)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING id`,
    [
      userId,
      dailyLog.id,
      parsed.mealType ?? mealType,
      text,
      source,
      totals.confidence,
      JSON.stringify(totals.assumptions),
      totals.caloriesBest,
      totals.caloriesMin,
      totals.caloriesMax,
      totals.proteinBest,
      Math.round(totals.proteinBest * 0.88 * 10) / 10,
      Math.round(totals.proteinBest * 1.12 * 10) / 10,
      totals.fatBest,
      totals.carbsBest,
    ]
  );

  for (const item of resolved) {
    await query(
      `INSERT INTO meal_items
        (meal_id, food_id, display_name, quantity, unit, prep_state, calories_best, protein_best, fat_best, carbs_best, range_json, confidence)
       VALUES ($1, $2, $3, $4, 'g', $5, $6, $7, $8, $9, $10, $11)`,
      [
        meal[0].id,
        item.foodId,
        item.displayName,
        item.quantityG,
        item.prepState,
        item.caloriesBest,
        item.proteinBest,
        item.fatBest,
        item.carbsBest,
        JSON.stringify({ min: item.caloriesMin, max: item.caloriesMax }),
        item.confidence,
      ]
    );
  }

  return { mealId: meal[0].id, totals, parsed, resolved };
}

export async function logWorkoutFromText(
  userId: string,
  text: string,
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  const today = new Date().toISOString().split('T')[0];
  const dailyLog = await getOrCreateDailyLog(userId, today);

  const parsed = await parseWorkoutText(text);
  const session = enrichWorkoutSession(parsed);
  const durationMin = parseDurationMinFromText(text);

  const workout = await query<{ id: string }>(
    `INSERT INTO workouts
      (user_id, daily_log_id, raw_input_text, source, workout_type, duration_min, total_volume_kg, fatigue_score, muscle_groups_json, rpe_session_avg, tags)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      userId,
      dailyLog.id,
      text,
      source,
      session.workoutType,
      durationMin,
      session.totalVolumeKg,
      session.fatigueScore,
      JSON.stringify(session.muscleGroups),
      session.rpeSessionAvg,
      session.tags,
    ]
  );

  for (let i = 0; i < session.exercises.length; i++) {
    const ex = session.exercises[i];
    const exRow = await query<{ id: string }>(
      `INSERT INTO workout_exercises (workout_id, exercise_name, exercise_canonical_id, muscle_groups, order_index)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [workout[0].id, ex.name, ex.canonicalId, ex.muscleGroups, i]
    );

    for (let j = 0; j < ex.sets.length; j++) {
      const s = ex.sets[j];
      await query(
        `INSERT INTO sets (workout_exercise_id, set_number, reps, load_kg, rpe, is_warmup, is_failure, is_drop_set, side)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          exRow[0].id,
          j + 1,
          s.reps ?? null,
          s.loadKg ?? null,
          s.rpe ?? null,
          s.isWarmup ?? false,
          s.isFailure ?? false,
          s.isDropSet ?? false,
          s.side ?? null,
        ]
      );
    }
  }

  const dayType: DayType =
    session.workoutType === 'cardio' || session.workoutType === 'walk' || session.workoutType === 'sport'
      ? 'cardio'
      : (session.muscleGroups.quads ?? 0) + (session.muscleGroups.glutes ?? 0) > 8
        ? 'leg'
        : 'upper';
  await query('UPDATE daily_logs SET day_type = $1 WHERE id = $2', [dayType, dailyLog.id]);

  const { whoopLink, stravaLink } = await linkLoggedWorkoutToWearables(userId, workout[0].id, today);

  const previous = await getPreviousWorkoutSession(userId, session.workoutType, today);
  const progression = compareProgression(session, previous);
  const exerciseProgression = compareExerciseProgression(session, previous);

  return { workoutId: workout[0].id, session, whoopLink, stravaLink, progression, exerciseProgression };
}

export async function logSoreness(
  userId: string,
  entries: Array<{ muscleGroup: string; score: number; painVsSoreness?: 'sore' | 'pain' }>
) {
  const today = new Date().toISOString().split('T')[0];
  const dailyLog = await getOrCreateDailyLog(userId, today);

  for (const e of entries) {
    await query(
      `INSERT INTO soreness_logs (user_id, daily_log_id, muscle_group, soreness_0_10, pain_vs_soreness)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, dailyLog.id, e.muscleGroup, e.score, e.painVsSoreness ?? 'sore']
    );
  }
}

export async function logSorenessFromText(userId: string, text: string) {
  const parsed = parseSorenessText(text);
  if (parsed.entries.length > 0) {
    await logSoreness(userId, parsed.entries);
  }
  return parsed;
}

export async function logBodyweight(userId: string, weightKg: number, isFasted = false) {
  const today = new Date().toISOString().split('T')[0];
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM bodyweight_logs
     WHERE user_id = $1 AND logged_at::date = $2::date
     ORDER BY logged_at DESC LIMIT 1`,
    [userId, today]
  );

  if (existing) {
    await query(
      `UPDATE bodyweight_logs
       SET weight_kg = $1, logged_at = NOW(), is_fasted = $2, source = 'manual'
       WHERE id = $3`,
      [weightKg, isFasted, existing.id]
    );
  } else {
    await query(
      `INSERT INTO bodyweight_logs (user_id, logged_at, weight_kg, source, is_fasted)
       VALUES ($1, NOW(), $2, 'manual', $3)`,
      [userId, weightKg, isFasted]
    );
  }

  const dailyLog = await getOrCreateDailyLog(userId, today);
  await query('UPDATE daily_logs SET morning_weight_kg = $1 WHERE id = $2', [weightKg, dailyLog.id]);
}

export async function getTodayState(userId: string, date: string) {
  const dailyLog = await queryOne<{
    id: string;
    day_type: string;
    sleep_hours_manual: number | null;
    energy_1_10: number | null;
    illness_flag: boolean;
  }>(
    'SELECT id, day_type, sleep_hours_manual, energy_1_10, illness_flag FROM daily_logs WHERE user_id = $1 AND log_date = $2',
    [userId, date]
  );

  const meals = await query<{ calories_best: number; protein_best: number; fat_best: number; carbs_best: number; confidence: number }>(
    `SELECT calories_best, protein_best, fat_best, carbs_best, confidence FROM meals m
     JOIN daily_logs dl ON dl.id = m.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2`,
    [userId, date]
  );

  const sorenessRows = await query<{ muscle_group: string; soreness_0_10: number }>(
    `SELECT muscle_group, MAX(soreness_0_10) as soreness_0_10
     FROM soreness_logs sl
     JOIN daily_logs dl ON dl.id = sl.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2
     GROUP BY muscle_group`,
    [userId, date]
  );

  const soreness: Record<string, number> = {};
  for (const s of sorenessRows) soreness[s.muscle_group] = Number(s.soreness_0_10);

  const injuries = await query<{
    body_area: string;
    status: string;
    restricted_movements: string[];
    restricted_activities: string[];
    pain_threshold_block: number;
  }>(
    `SELECT body_area, status, restricted_movements, restricted_activities, pain_threshold_block
     FROM injuries_constraints WHERE user_id = $1 AND deleted_at IS NULL`,
    [userId]
  );

  const profile = await queryOne<{
    base_calories_kcal: number;
    base_protein_g: number;
    leg_day_calorie_bump: number;
    sports: string[];
  }>('SELECT base_calories_kcal, base_protein_g, leg_day_calorie_bump, sports FROM user_profile_constraints WHERE user_id = $1', [userId]);

  const weights = await query<{ weight_kg: number; logged_at: string }>(
    `SELECT weight_kg, logged_at FROM bodyweight_logs WHERE user_id = $1 ORDER BY logged_at DESC LIMIT 14`,
    [userId]
  );

  const yesterday = new Date(date);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];

  const yesterdayWorkout = await queryOne<{ workout_type: string; muscle_groups_json: Record<string, number> }>(
    `SELECT workout_type, muscle_groups_json FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY w.started_at DESC LIMIT 1`,
    [userId, yesterdayStr]
  );

  return {
    dailyLog,
    meals,
    soreness,
    injuries,
    profile,
    weights: weights.map((w) => ({ date: new Date(w.logged_at), kg: Number(w.weight_kg) })),
    yesterdayWorkout,
  };
}

export async function completeOnboarding(userId: string, data: {
  name: string;
  sex: 'male' | 'female' | 'other';
  birthDate: string;
  heightCm: number;
  weightKg: number;
  phaseType: string;
  targetWeightKg: number;
  sports: string[];
  injuries: Array<{ bodyArea: string; status: string; description: string; restrictedMovements: string[] }>;
  baseCalories: number;
  baseProtein: number;
  legDayBump: number;
}) {
  await query(
    `UPDATE users SET name = $1, sex = $2, birth_date = $3, height_cm = $4, onboarding_completed_at = NOW() WHERE id = $5`,
    [data.name, data.sex, data.birthDate, data.heightCm, userId]
  );

  await query(
    `UPDATE user_profile_constraints SET sports = $1, base_calories_kcal = $2, base_protein_g = $3, leg_day_calorie_bump = $4 WHERE user_id = $5`,
    [data.sports, data.baseCalories, data.baseProtein, data.legDayBump, userId]
  );

  await query('UPDATE goals_phases SET is_active = false WHERE user_id = $1', [userId]);
  await query(
    `INSERT INTO goals_phases (user_id, phase_type, target_weight_kg, is_active) VALUES ($1, $2, $3, true)`,
    [userId, data.phaseType, data.targetWeightKg]
  );

  for (const inj of data.injuries) {
    await query(
      `INSERT INTO injuries_constraints (user_id, body_area, status, description, restricted_movements)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, inj.bodyArea, inj.status, inj.description, inj.restrictedMovements]
    );
  }

  await logBodyweight(userId, data.weightKg, true);
}
