import { query, queryOne, withTransaction } from '../db/client';
import { mealInputForStorage } from './meal-display';
import { estimateMealFromText } from './food-llm-estimate';
import { validateMealPayload } from './food-llm-validate';
import { toNormalizedMealLog } from '@apex/shared';
import { parseWorkoutText, prepareWorkoutSession, compareProgression, compareExerciseProgression, parseWorkoutStructured, type ParsedWorkoutSession, type WorkoutPrepareResult } from './workout-parser';
import { getPreviousWorkoutSession } from './workout-progression';
import { parseSorenessText } from './soreness-parser';
import { linkLoggedWorkoutToWearables, type StravaSessionLink, type WhoopWorkoutLink } from './activity-wearable-sync';
import { parseDurationMinFromText } from '@apex/shared';
import type { DayType, MealType } from '@apex/shared';
import type { ParsedMacroEstimates } from '@apex/shared';
import { resolveAthleteLocalDate } from '../utils/athlete-date';
import { addDaysIso, toIsoDateString } from '../utils/dates';

function macroMid(range: { min: number; max: number }): number {
  return Math.round((range.min + range.max) / 2);
}

export async function getOrCreateDailyLog(userId: string, date: string) {
  let log = await queryOne<{ id: string }>(
    'SELECT id FROM daily_logs WHERE user_id = $1 AND log_date = $2',
    [userId, date]
  );
  if (!log) {
    const inserted = await query<{ id: string }>(
      `INSERT INTO daily_logs (user_id, log_date, day_type) VALUES ($1, $2, 'upper')
       ON CONFLICT (user_id, log_date) DO NOTHING RETURNING id`,
      [userId, date]
    );
    log = inserted[0] ?? await queryOne<{ id: string }>(
      'SELECT id FROM daily_logs WHERE user_id = $1 AND log_date = $2',
      [userId, date]
    );
  }
  return log!;
}

export async function lockDiaryDay(userId: string, date: string) {
  const dailyLog = await getOrCreateDailyLog(userId, date);
  await query('SELECT id FROM daily_logs WHERE id = $1 FOR UPDATE', [dailyLog.id]);
  return dailyLog;
}

export async function logMealFromText(
  userId: string,
  text: string,
  mealType: MealType = 'lunch',
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  const today = await resolveAthleteLocalDate(userId);
  const { meal, needsClarification } = await prepareMealEstimate(text, mealType);
  const result = await logMealFromLlmEstimate(userId, today, meal, source);
  return { ...result, needsClarification };
}

export async function prepareMealEstimate(text: string, mealType: MealType) {
  const estimate = await estimateMealFromText(text, mealType);
  const validation = await validateMealPayload({
    description: estimate.description,
    meal_type: estimate.mealType ?? mealType,
    calories_kcal: estimate.caloriesKcal,
    protein_g: estimate.proteinG,
    carbs_g: estimate.carbsG,
    fat_g: estimate.fatG,
    confidence: estimate.confidence,
  });
  const normalized = toNormalizedMealLog(validation.meal, mealType);
  const assumptions = [
    ...estimate.assumptions,
    ...validation.validatorNotes.map((n) => `Validator: ${n}`),
    ...(validation.adjusted ? ['Macros adjusted by validation pass'] : []),
  ];
  return {
    meal: {
      description: normalized.description,
      mealType: normalized.mealType,
      caloriesKcal: normalized.caloriesKcal,
      proteinG: normalized.proteinG,
      carbsG: normalized.carbsG,
      fatG: normalized.fatG,
      confidence: normalized.confidence,
      assumptions,
    } satisfies LlmMealLogInput,
    needsClarification: estimate.needsClarification,
  };
}

export interface LlmMealLogInput {
  description: string;
  mealType?: MealType;
  caloriesKcal: number;
  proteinG: number;
  carbsG?: number | null;
  fatG?: number | null;
  fiberG?: number | null;
  confidence?: number;
  assumptions?: string[];
}

export function mealEstimateTotals(meal: LlmMealLogInput) {
  const calories = Math.max(0, Math.round(meal.caloriesKcal));
  const protein = Math.max(0, Math.round(meal.proteinG * 10) / 10);
  const fat = meal.fatG != null ? Math.max(0, Math.round(meal.fatG)) : 0;
  const carbs = meal.carbsG != null ? Math.max(0, Math.round(meal.carbsG)) : 0;
  const fiber = meal.fiberG != null ? Math.max(0, Math.round(meal.fiberG * 10) / 10) : null;
  const confidence = meal.confidence ?? 0.78;
  const margin = Math.max(40, Math.round(calories * 0.12));

  return {
    caloriesBest: calories,
    caloriesMin: Math.max(0, calories - margin),
    caloriesMax: calories + margin,
    proteinBest: protein,
    fatBest: fat,
    carbsBest: carbs,
    fiberBest: fiber,
    confidence,
    assumptions: meal.assumptions?.length
      ? meal.assumptions
      : ['Coach LLM estimate from natural language'],
  };
}

/** Save a meal using coach LLM macro estimates (no food-catalog parser). */
export async function logMealFromLlmEstimate(
  userId: string,
  date: string,
  meal: LlmMealLogInput,
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  return withTransaction(async () => {
    const dailyLog = await lockDiaryDay(userId, date);
    const totals = mealEstimateTotals(meal);
    const mealType = meal.mealType ?? 'lunch';
    const storedInput = mealInputForStorage(meal.description.trim(), []);

    const row = await query<{ id: string }>(
      `INSERT INTO meals
        (user_id, daily_log_id, meal_type, raw_input_text, source, confidence, assumptions_json,
         calories_best, calories_min, calories_max, protein_best, protein_min, protein_max, fat_best, carbs_best, fiber_best)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id`,
      [
        userId,
        dailyLog.id,
        mealType,
        storedInput,
        source,
        totals.confidence,
        JSON.stringify(totals.assumptions),
        totals.caloriesBest,
        totals.caloriesMin,
        totals.caloriesMax,
        totals.proteinBest,
        proteinEstimateRange(totals.proteinBest).min,
        proteinEstimateRange(totals.proteinBest).max,
        totals.fatBest,
        totals.carbsBest,
        totals.fiberBest,
      ]
    );

    return { mealId: row[0].id, totals };
  });
}

export function proteinEstimateRange(protein: number) {
  return { min: Math.round(protein * 0.88 * 10) / 10, max: Math.round(protein * 1.12 * 10) / 10 };
}

/** Remove all meals for a calendar day (empty food diary). */
export async function clearDayMeals(userId: string, date: string) {
  return withTransaction(async () => {
    const dailyLog = await lockDiaryDay(userId, date);
    const deleted = await query<{ id: string }>(
      'DELETE FROM meals WHERE daily_log_id = $1 RETURNING id',
      [dailyLog.id]
    );
    return { clearedCount: deleted.length, date };
  });
}

/** Collapse duplicate meal logs for one slot — keeps the most complete entry. */
export async function dedupeMealsByType(userId: string, date: string, mealType: MealType) {
  return withTransaction(async () => {
    const dailyLog = await lockDiaryDay(userId, date);
    const meals = await query<{ id: string; raw_input_text: string | null; calories_best: string }>(
      `SELECT id, raw_input_text, calories_best
       FROM meals
       WHERE daily_log_id = $1 AND meal_type = $2
       ORDER BY logged_at ASC`,
      [dailyLog.id, mealType]
    );

    if (meals.length <= 1) {
      const only = meals[0];
      return {
        removedCount: 0,
        keptMealId: only?.id ?? null,
        keptCalories: only ? Number(only.calories_best) : null,
        mealType,
      };
    }

    const keep = meals.reduce((best, row) => {
      const bestLen = best.raw_input_text?.length ?? 0;
      const rowLen = row.raw_input_text?.length ?? 0;
      if (rowLen !== bestLen) return rowLen > bestLen ? row : best;
      return row;
    });

    const removeIds = meals.filter((m) => m.id !== keep.id).map((m) => m.id);
    if (removeIds.length) {
      await query('DELETE FROM meals WHERE id = ANY($1::uuid[])', [removeIds]);
    }

    return {
      removedCount: removeIds.length,
      keptMealId: keep.id,
      keptCalories: Number(keep.calories_best),
      mealType,
    };
  });
}

/** Replace all meals for a day with one macro-estimate day total. */
export async function replaceDayMealsWithMacroEstimates(
  userId: string,
  date: string,
  estimates: ParsedMacroEstimates
) {
  const calories = estimates.calories;
  if (!calories) {
    throw new Error('Need calorie estimate to set day total');
  }

  return withTransaction(async () => {
    const dailyLog = await lockDiaryDay(userId, date);
    await query('DELETE FROM meals WHERE daily_log_id = $1', [dailyLog.id]);

    const calMid = macroMid(calories);
    const proMid = estimates.protein ? macroMid(estimates.protein) : 0;
    const fatMid = estimates.fat ? macroMid(estimates.fat) : 0;
    const carbsMid = estimates.carbs ? macroMid(estimates.carbs) : 0;
    const fiberMid = estimates.fiber ? macroMid(estimates.fiber) : null;

    const totals = {
      caloriesBest: calMid,
      caloriesMin: calories.min,
      caloriesMax: calories.max,
      proteinBest: proMid,
      fatBest: fatMid,
      carbsBest: carbsMid,
      fiberBest: fiberMid,
      confidence: 0.82,
      assumptions: ['Day total from coach macro estimate. Earlier meal logs replaced'],
    };

    const meal = await query<{ id: string }>(
      `INSERT INTO meals
        (user_id, daily_log_id, meal_type, raw_input_text, source, confidence, assumptions_json,
         calories_best, calories_min, calories_max, protein_best, protein_min, protein_max, fat_best, carbs_best, fiber_best)
       VALUES ($1, $2, 'dinner', $3, 'chat', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        userId,
        dailyLog.id,
        'Day total (macro estimate)',
        totals.confidence,
        JSON.stringify(totals.assumptions),
        totals.caloriesBest,
        totals.caloriesMin,
        totals.caloriesMax,
        totals.proteinBest,
        estimates.protein
          ? Math.round(totals.proteinBest * 0.88 * 10) / 10
          : totals.proteinBest,
        estimates.protein
          ? Math.round(totals.proteinBest * 1.12 * 10) / 10
          : totals.proteinBest,
        totals.fatBest,
        totals.carbsBest,
        totals.fiberBest,
      ]
    );

    return { mealId: meal[0].id, totals };
  });
}

/** Update stored fiber for today's diary (day-total row preferred). */
export async function updateDayFiberG(userId: string, date: string, fiberG: number) {
  return withTransaction(async () => {
    const dailyLog = await lockDiaryDay(userId, date);
    const fiber = Math.max(0, Math.round(fiberG * 10) / 10);

    const dayTotal = await queryOne<{ id: string }>(
      `SELECT id FROM meals
       WHERE daily_log_id = $1 AND raw_input_text = 'Day total (macro estimate)'
       LIMIT 1`,
      [dailyLog.id]
    );

    const target =
      dayTotal ??
      (await queryOne<{ id: string }>(
        `SELECT id FROM meals WHERE daily_log_id = $1 ORDER BY logged_at DESC LIMIT 1`,
        [dailyLog.id]
      ));

    if (!target) {
      throw new Error('No meals logged for today — log food or a day total first');
    }

    await query('UPDATE meals SET fiber_best = $1 WHERE id = $2', [fiber, target.id]);
    return { mealId: target.id, fiberBest: fiber };
  });
}

export async function logWorkoutFromSession(
  userId: string,
  session: ParsedWorkoutSession,
  rawInputText: string,
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  const today = await resolveAthleteLocalDate(userId);
  return withTransaction(async () => {
    const dailyLog = await getOrCreateDailyLog(userId, today);
    const durationMin = session.durationMin ?? parseDurationMinFromText(rawInputText);

    const workout = await query<{ id: string }>(
      `INSERT INTO workouts
        (user_id, daily_log_id, raw_input_text, source, workout_type, duration_min, total_volume_kg, fatigue_score, muscle_groups_json, rpe_session_avg, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        userId,
        dailyLog.id,
        rawInputText,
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
        ? 'sport'
        : (session.muscleGroups.quads ?? 0) + (session.muscleGroups.glutes ?? 0) > 8
          ? 'leg'
          : 'upper';
    await query('UPDATE daily_logs SET day_type = $1 WHERE id = $2', [dayType, dailyLog.id]);

    const { whoopLink, stravaLink } = await linkLoggedWorkoutToWearables(userId, workout[0].id, today);

    const previous = await getPreviousWorkoutSession(userId, session.workoutType, today);
    const progression = compareProgression(session, previous);
    const exerciseProgression = compareExerciseProgression(session, previous);

    return { workoutId: workout[0].id, session, whoopLink, stravaLink, progression, exerciseProgression };
  });
}

/** Log estimated activity burn when WHOOP/Strava have no calories (e.g. strength without wearable). */
export async function logManualActivityBurn(
  userId: string,
  date: string,
  input: { caloriesKcal: number; label: string; durationMin?: number | null },
  source: 'chat' | 'voice' | 'manual' = 'chat'
) {
  const dailyLog = await getOrCreateDailyLog(userId, date);
  const workout = await query<{ id: string }>(
    `INSERT INTO workouts
      (user_id, daily_log_id, raw_input_text, source, workout_type, duration_min,
       total_volume_kg, fatigue_score, muscle_groups_json, tags, estimated_calories_kcal)
     VALUES ($1, $2, $3, $4, 'lift', $5, 0, 4, '{}', ARRAY['manual_burn']::text[], $6)
     RETURNING id`,
    [
      userId,
      dailyLog.id,
      input.label,
      source,
      input.durationMin ?? null,
      Math.round(input.caloriesKcal),
    ]
  );

  return {
    workoutId: workout[0].id,
    caloriesKcal: Math.round(input.caloriesKcal),
    label: input.label,
  };
}

export async function logWorkoutFromStructured(
  userId: string,
  raw: unknown,
  source: 'chat' | 'voice' | 'manual' = 'chat'
): Promise<
  WorkoutPrepareResult & {
    workoutId?: string;
    whoopLink?: WhoopWorkoutLink | null;
    stravaLink?: StravaSessionLink | null;
    progression?: ReturnType<typeof compareProgression>;
    exerciseProgression?: ReturnType<typeof compareExerciseProgression>;
  }
> {
  const prepared = await parseWorkoutStructured(raw, userId);
  if (!prepared) throw new Error('Invalid workout payload');
  if (!prepared.ok) {
    return prepared;
  }
  const rawText = prepared.session.rawSummary?.trim() || 'Logged workout';
  const saved = await logWorkoutFromSession(userId, prepared.session, rawText, source);
  const { session: _loggedSession, ...links } = saved;
  return { ok: true, session: prepared.session, ...links };
}

export async function logWorkoutFromText(
  userId: string,
  text: string,
  source: 'chat' | 'voice' | 'manual' = 'chat'
): Promise<
  WorkoutPrepareResult & {
    workoutId?: string;
    whoopLink?: WhoopWorkoutLink | null;
    stravaLink?: StravaSessionLink | null;
    progression?: ReturnType<typeof compareProgression>;
    exerciseProgression?: ReturnType<typeof compareExerciseProgression>;
  }
> {
  const parsed = await parseWorkoutText(text, userId);
  const prepared = await prepareWorkoutSession(parsed, userId);
  if (!prepared.ok) {
    return prepared;
  }
  const saved = await logWorkoutFromSession(userId, prepared.session, text, source);
  const { session: _loggedSession, ...links } = saved;
  return { ok: true, session: prepared.session, ...links };
}

export async function logSoreness(
  userId: string,
  entries: Array<{ muscleGroup: string; score: number; painVsSoreness?: 'sore' | 'pain' }>
) {
  const today = await resolveAthleteLocalDate(userId);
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
  const parsed = await parseSorenessText(text);
  if (parsed.entries.length > 0) {
    await logSoreness(userId, parsed.entries);
  }
  return parsed;
}

export async function logBodyweight(userId: string, weightKg: number, isFasted = false) {
  const today = await resolveAthleteLocalDate(userId);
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

/** Priority for current weight — exported for tests. */
export function pickLatestWeightKg(
  todayManual: number | null | undefined,
  morningWeight: number | null | undefined,
  priorManual: number | null | undefined
): number | null {
  if (todayManual != null) return todayManual;
  if (morningWeight != null) return morningWeight;
  if (priorManual != null) return priorManual;
  return null;
}

/** Manual / daily-log weight for goals — carries forward until user logs again (ignores WHOOP profile spam). */
export async function resolveLatestWeightKg(userId: string, asOfDate: string): Promise<number | null> {
  const todayManual = await queryOne<{ weight_kg: number }>(
    `SELECT weight_kg FROM bodyweight_logs
     WHERE user_id = $1 AND logged_at::date = $2::date AND source = 'manual'
     ORDER BY logged_at DESC LIMIT 1`,
    [userId, asOfDate]
  );
  const morning = await queryOne<{ morning_weight_kg: number | null }>(
    `SELECT morning_weight_kg FROM daily_logs WHERE user_id = $1 AND log_date = $2`,
    [userId, asOfDate]
  );
  const priorManual = await queryOne<{ weight_kg: number }>(
    `SELECT weight_kg FROM bodyweight_logs
     WHERE user_id = $1 AND source = 'manual' AND logged_at::date <= $2::date
     ORDER BY logged_at DESC LIMIT 1`,
    [userId, asOfDate]
  );

  return pickLatestWeightKg(
    todayManual ? Number(todayManual.weight_kg) : null,
    morning?.morning_weight_kg != null ? Number(morning.morning_weight_kg) : null,
    priorManual ? Number(priorManual.weight_kg) : null
  );
}

/** Manual / daily-log weight entry for profile display — same priority as resolveLatestWeightKg. */
export async function resolveLatestWeightEntry(
  userId: string,
  asOfDate: string
): Promise<{ weightKg: number; loggedAt: string } | null> {
  const todayManual = await queryOne<{ weight_kg: string; logged_at: string }>(
    `SELECT weight_kg, logged_at FROM bodyweight_logs
     WHERE user_id = $1 AND logged_at::date = $2::date AND source = 'manual'
     ORDER BY logged_at DESC LIMIT 1`,
    [userId, asOfDate]
  );
  if (todayManual) {
    return {
      weightKg: Number(todayManual.weight_kg),
      loggedAt: toIsoDateString(todayManual.logged_at),
    };
  }

  const morning = await queryOne<{ morning_weight_kg: string | null; log_date: string }>(
    `SELECT morning_weight_kg, log_date FROM daily_logs WHERE user_id = $1 AND log_date = $2`,
    [userId, asOfDate]
  );
  if (morning?.morning_weight_kg != null) {
    return {
      weightKg: Number(morning.morning_weight_kg),
      loggedAt: toIsoDateString(morning.log_date),
    };
  }

  const priorManual = await queryOne<{ weight_kg: string; logged_at: string }>(
    `SELECT weight_kg, logged_at FROM bodyweight_logs
     WHERE user_id = $1 AND source = 'manual' AND logged_at::date <= $2::date
     ORDER BY logged_at DESC LIMIT 1`,
    [userId, asOfDate]
  );
  if (priorManual) {
    return {
      weightKg: Number(priorManual.weight_kg),
      loggedAt: toIsoDateString(priorManual.logged_at),
    };
  }

  return null;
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
    `SELECT weight_kg, logged_at FROM bodyweight_logs
     WHERE user_id = $1 AND source = 'manual'
     ORDER BY logged_at DESC LIMIT 14`,
    [userId]
  );

  const latestWeightKg = await resolveLatestWeightKg(userId, date);

  const yesterdayStr = addDaysIso(date, -1);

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
    latestWeightKg,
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
