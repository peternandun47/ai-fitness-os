import type {
  CardioSnapshot,
  CoachBrief,
  DayType,
  HrZonesLoadSummary,
  PhaseType,
  SorenessMap,
} from '@ai-fitness-os/shared';
import { underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { weightTrendKgPerWeek } from './calculations';
import { formatCardioSessionForLlm } from './cardio-context';
import { getTodayState } from './ledger';
import { formatMealSummary } from './meal-display';
import {
  buildDailyRecommendation,
  effectiveTrainingDay,
  formatSignalsForLlm,
  type DailyRecommendation,
  type RecommendationInput,
} from './recommendation-engine';
import { buildTodayActivities, type TodayActivity } from './today-activities';
import {
  buildRecommendationInputFromState,
  getWearableCoachingSnapshot,
  type WearableCoachingSnapshot,
} from './wearable-coaching';
import { formatSleepStages, formatWhoopWorkoutLine, getWhoopDayDetail, type WhoopDayDetail } from './whoop-detail';
import { formatRecentDecisionsForLlm, getRecentDecisions } from './coach-decision-history';
import { formatMemoryForLlm, loadCoachMemory } from './coach-memory';
import { buildWeeklyLlmContext } from './llm-coach-context';
import { loadTodayProgressionNote } from './workout-progression';
import {
  getCachedAthleteContext,
  setCachedAthleteContext,
} from './athlete-context-cache';
import type { WeeklyMetrics } from '@ai-fitness-os/shared';

export interface AthleteContextProfile {
  phase: PhaseType | null;
  goalNotes: string | null;
  constraintLabels: string[];
}

export interface AthleteContextOverlays {
  userQuery?: string;
  requestType?: string;
  activity?: string;
  memoryContext?: string;
  recentChat?: string;
  recentDecisions?: string;
  progressionNote?: string;
  foodConfidenceToday?: number;
  sorenessConfidence?: number;
}

export interface AthleteContextFacts {
  date: string;
  dayType: DayType;
  trainingPosture: string;
  readiness: string;
  illnessFlag: boolean;
  manualEnergy: number | null;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
    fatEaten: number;
    carbsEaten: number;
    mealCount: number;
  };
  recovery: {
    band: string;
    sleepHours: number | null;
    whoopRecoveryPct: number | null;
    whoopSleepScore: number | null;
    hrvMs: number | null;
    hrvVsBaselinePct: number | null;
    restingHr: number | null;
  };
  load: {
    strainToday: number | null;
    strain7dAvg: number | null;
    weeklyHardDays: number;
    hrZones: HrZonesLoadSummary;
    weeklyCardioMinutes: number;
    weeklyRunKm: number;
    weeklyRideKm: number;
    legStrainPercentile: number | null;
    activeCalories: number | null;
  };
  weight: {
    latestKg: number | null;
    trendKgPerWeek: number | null;
  };
  wearable: {
    whoopConnected: boolean;
    stravaConnected: boolean;
    lastSyncAt: string | null;
  };
  recommendations: {
    workout: string;
    cardio: string;
    recovery: string;
  };
  calorieAdjustmentReason: string | null;
  confidence: {
    foodToday: number;
    soreness: number;
    overall: number;
  };
}

export interface AthleteContextNarrative {
  athleteProfile: string;
  nutrition: string;
  whoop: string | null;
  strava: string | null;
  activities: string;
  trainingLoad: string;
  soreness: string;
  injuries: string;
  signals: string;
  memory?: string;
  recentChat?: string;
  recentDecisions?: string;
  progression?: string;
}

/** Single source of truth for coaching intelligence — built once per user/date. */
export interface AthleteContext {
  userId: string;
  date: string;
  profile: AthleteContextProfile;
  recommendationInput: RecommendationInput;
  recommendation: DailyRecommendation;
  wearableSnapshot: WearableCoachingSnapshot;
  whoopDetail: WhoopDayDetail | null;
  whoopDetailYesterday: WhoopDayDetail | null;
  todayActivities: TodayActivity[];
  yesterdayActivities: TodayActivity[];
  todayWorkouts: Array<{ type: string; volumeKg: number; fatigue: number; summary: string | null }>;
  topSoreness: Array<[string, number]>;
  activeInjuries: Array<{ body_area: string; status: string }>;
  facts: AthleteContextFacts;
  narrative: AthleteContextNarrative;
  citeableNumbers: Record<string, string | number | null>;
  overlays: AthleteContextOverlays;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function formatSoreness(map: SorenessMap): string {
  const entries = Object.entries(map).filter(([, v]) => v > 0);
  if (!entries.length) return 'No soreness logged today.';
  return entries.map(([k, v]) => `${underscoreToSpace(k)} ${v}/10`).join(', ');
}

function formatStravaBrief(cardio: CardioSnapshot | null | undefined): string | null {
  if (!cardio?.connected) return null;

  const lines: string[] = [
    `Connected. Last sync: ${cardio.lastSyncAt ?? 'unknown'}.`,
    `7-day unique cardio: ${cardio.weeklyMinutes} min | run ${cardio.weeklyDistanceKm.run} km | ride ${cardio.weeklyDistanceKm.ride} km | swim ${cardio.weeklyDistanceKm.swim} km`,
  ];

  if (cardio.weeklyAvgHr != null) lines.push(`Weighted avg HR: ${cardio.weeklyAvgHr} bpm`);
  if (cardio.hardSessionDays7d > 0) lines.push(`Hard cardio days (7d): ${cardio.hardSessionDays7d}`);
  if (cardio.overlapMinutesWithWhoop && cardio.overlapMinutesWithWhoop > 0) {
    lines.push(`${cardio.overlapMinutesWithWhoop} min overlaps WHOOP (deduped from Strava load totals)`);
  }
  if (cardio.hoursSinceLastHardCardio != null) {
    lines.push(`Hours since last hard cardio: ${cardio.hoursSinceLastHardCardio}`);
  }

  if (cardio.todaySessions.length) {
    lines.push('Today:');
    for (const s of cardio.todaySessions) lines.push(`  - ${formatCardioSessionForLlm(s)}`);
  }

  if (cardio.weekSessions.length) {
    lines.push('Recent sessions (newest first):');
    for (const s of cardio.weekSessions.slice(0, 8)) {
      lines.push(`  - ${formatCardioSessionForLlm(s)}`);
    }
    if (cardio.weekSessions.length > 8) {
      lines.push(`  - …and ${cardio.weekSessions.length - 8} more this week`);
    }
  } else {
    lines.push('No Strava activities in the last 7 days.');
  }

  return lines.join('\n');
}

function formatWhoopBrief(input: RecommendationInput, whoopDetail: WhoopDayDetail | null): string | null {
  if (!input.whoopConnected) return null;

  const lines: string[] = [];
  if (input.whoopRecoveryPct != null) lines.push(`Recovery: ${Math.round(input.whoopRecoveryPct)}%`);
  if (input.whoopStrainToday != null) lines.push(`Strain today: ${input.whoopStrainToday}`);
  if (input.whoopStrain7dAvg != null) lines.push(`Strain 7d avg: ${input.whoopStrain7dAvg}`);
  if (input.whoopSleepScore != null) lines.push(`Sleep score: ${Math.round(input.whoopSleepScore)}%`);
  if (input.sleepHours != null) lines.push(`Sleep hours: ${input.sleepHours}`);
  if (input.hrvMs != null) lines.push(`HRV (RMSSD): ${Math.round(input.hrvMs)} ms`);
  if (input.hrvVsBaselinePct != null) lines.push(`HRV vs baseline: ${input.hrvVsBaselinePct}%`);
  if (input.restingHr != null) lines.push(`Resting HR: ${Math.round(input.restingHr)} bpm`);
  if (input.whoopActiveCalories != null) lines.push(`Active burn: ${input.whoopActiveCalories} kcal`);

  if (whoopDetail?.sleepStages) {
    lines.push(`Sleep stages: ${formatSleepStages(whoopDetail.sleepStages)}`);
  }
  if (whoopDetail?.workouts.length) {
    lines.push('WHOOP workouts today:');
    for (const w of whoopDetail.workouts) lines.push(`  - ${formatWhoopWorkoutLine(w)}`);
  }

  const whoopWeek = input.whoopWeek ?? [];
  if (whoopWeek.length > 1) {
    const recoveries = whoopWeek
      .filter((d) => d.recoveryScore != null)
      .map((d) => `${d.metricDate}: ${Math.round(Number(d.recoveryScore))}%`)
      .slice(0, 7);
    if (recoveries.length) lines.push(`Recovery trend (7d): ${recoveries.join(', ')}`);

    const sleepTrend = whoopWeek
      .filter((d) => d.sleepScore != null || d.sleepMin != null)
      .map((d) => {
        const score = d.sleepScore != null ? `${Math.round(Number(d.sleepScore))}%` : 'n/a';
        const hrs =
          d.sleepMin != null ? `${Math.round((Number(d.sleepMin) / 60) * 10) / 10}h` : 'n/a';
        return `${d.metricDate}: score ${score}, ${hrs}`;
      })
      .slice(0, 7);
    if (sleepTrend.length) lines.push(`Sleep trend (7d): ${sleepTrend.join('; ')}`);
  }

  if (input.cardio?.connected && input.stravaConnected) {
    lines.push('WHOOP handles recovery/strain; Strava handles cardio detail (deduped when both see the same session).');
  }

  return lines.length ? lines.join('\n') : 'WHOOP connected but no metrics synced for today.';
}

function formatActivitiesBrief(today: TodayActivity[], yesterday: TodayActivity[]): string {
  const lines: string[] = [];
  if (today.length) {
    lines.push('Today:');
    for (const a of today) {
      lines.push(`  - ${a.title} (${a.kind})${a.meta ? ` · ${a.meta}` : ''}`);
    }
  }
  if (yesterday.length) {
    lines.push('Yesterday:');
    for (const a of yesterday) {
      lines.push(`  - ${a.title} (${a.kind})${a.meta ? ` · ${a.meta}` : ''}`);
    }
  }
  if (!lines.length) return 'No wearable or logged activities today or yesterday.';
  return lines.join('\n');
}

function formatInjuriesBrief(input: RecommendationInput): string {
  if (!input.injuries.length) return 'No active injuries logged.';
  return input.injuries
    .map((i) => {
      const restrictions = [...i.restrictedMovements, ...i.restrictedActivities];
      const pain =
        i.painThresholdBlock > 0 ? ` · pain block threshold ${i.painThresholdBlock}/10` : '';
      const caps = restrictions.length ? ` · limits: ${restrictions.join(', ')}` : '';
      return `${i.bodyArea} (${i.status})${caps}${pain}`;
    })
    .join('\n');
}

function formatAthleteProfile(profile: AthleteContextProfile, input: RecommendationInput): string {
  const lines: string[] = [];
  if (profile.phase) lines.push(`Phase: ${profile.phase}`);
  if (profile.goalNotes) lines.push(`Goal: ${profile.goalNotes}`);
  if (profile.constraintLabels.length) lines.push(`Constraints: ${profile.constraintLabels.join(', ')}`);
  lines.push(
    input.dayType === 'rest'
      ? 'Schedule today: active recovery (no heavy lifting)'
      : `Schedule today: ${input.dayType}`
  );
  const trainingDay = effectiveTrainingDay(input);
  if (trainingDay !== input.dayType) {
    lines.push(`Coaching as: ${trainingDay} (green WHOOP — not a sedentary rest day)`);
  }
  if (input.illnessFlag) lines.push('Illness flagged today.');
  if (input.manualEnergy != null) lines.push(`Manual energy: ${input.manualEnergy}/10`);
  return lines.join('\n');
}

function buildCiteableNumbers(
  input: RecommendationInput,
  rec: DailyRecommendation,
  weightTrend: number | null,
  latestWeight: number | null
): Record<string, string | number | null> {
  const cardio = input.cardio;
  const { nutrition } = rec;
  const citeable: Record<string, string | number | null> = {
    calories_eaten: nutrition.caloriesEaten,
    calories_target: nutrition.caloriesTarget,
    calories_remaining: nutrition.caloriesRemaining,
    protein_eaten: nutrition.proteinEaten,
    protein_target: nutrition.proteinTarget,
    protein_remaining: nutrition.proteinRemaining,
    weekly_hard_sessions: input.weeklyHardSessions,
  };

  if (nutrition.fatEaten != null) citeable.fat_eaten = nutrition.fatEaten;
  if (nutrition.carbsEaten != null) citeable.carbs_eaten = nutrition.carbsEaten;
  if (input.whoopRecoveryPct != null) citeable.whoop_recovery_pct = Math.round(input.whoopRecoveryPct);
  if (input.whoopStrainToday != null) citeable.whoop_strain = input.whoopStrainToday;
  if (input.whoopStrain7dAvg != null) citeable.whoop_strain_7d_avg = input.whoopStrain7dAvg;
  if (input.whoopSleepScore != null) citeable.whoop_sleep_score = Math.round(input.whoopSleepScore);
  if (input.hrvMs != null) citeable.hrv_ms = Math.round(input.hrvMs);
  if (input.hrvVsBaselinePct != null) citeable.hrv_vs_baseline_pct = input.hrvVsBaselinePct;
  if (input.restingHr != null) citeable.resting_hr = Math.round(input.restingHr);
  if (input.whoopActiveCalories != null) citeable.active_calories = input.whoopActiveCalories;
  if (latestWeight != null) citeable.weight_latest_kg = Math.round(latestWeight * 10) / 10;
  if (weightTrend != null) citeable.weight_trend_kg_per_week = weightTrend;
  if (input.weeklyLegVolumePercentile != null) {
    citeable.leg_strain_percentile = input.weeklyLegVolumePercentile;
  }

  if (cardio?.connected) {
    citeable.weekly_cardio_minutes = cardio.weeklyMinutes;
    citeable.weekly_run_km = cardio.weeklyDistanceKm.run;
    citeable.weekly_ride_km = cardio.weeklyDistanceKm.ride;
    citeable.strava_hard_days_7d = cardio.hardSessionDays7d;
    if (cardio.overlapMinutesWithWhoop) citeable.strava_whoop_overlap_min = cardio.overlapMinutesWithWhoop;
    if (cardio.weeklyAvgHr != null) citeable.strava_weekly_avg_hr = cardio.weeklyAvgHr;
  }

  return citeable;
}

function buildFacts(
  input: RecommendationInput,
  rec: DailyRecommendation,
  snapshot: WearableCoachingSnapshot,
  weightTrend: number | null,
  latestWeight: number | null,
  overlays: AthleteContextOverlays
): AthleteContextFacts {
  const { nutrition } = rec;
  const foodConfidence = overlays.foodConfidenceToday ?? 0.8;
  const sorenessConfidence = overlays.sorenessConfidence ?? (Object.keys(input.soreness).length > 0 ? 0.95 : 0.6);
  const overallConfidence = Math.min(foodConfidence, sorenessConfidence, 0.9);

  return {
    date: input.date.toISOString().split('T')[0],
    dayType: input.dayType,
    trainingPosture: rec.readiness,
    readiness: rec.readiness,
    illnessFlag: input.illnessFlag,
    manualEnergy: input.manualEnergy,
    nutrition: {
      caloriesEaten: nutrition.caloriesEaten,
      caloriesTarget: nutrition.caloriesTarget,
      caloriesRemaining: nutrition.caloriesRemaining,
      proteinEaten: nutrition.proteinEaten,
      proteinTarget: nutrition.proteinTarget,
      proteinRemaining: nutrition.proteinRemaining,
      fatEaten: nutrition.fatEaten ?? 0,
      carbsEaten: nutrition.carbsEaten ?? 0,
      mealCount: input.meals.length,
    },
    recovery: {
      band: input.recoveryBand,
      sleepHours: input.sleepHours,
      whoopRecoveryPct: input.whoopRecoveryPct ?? null,
      whoopSleepScore: input.whoopSleepScore ?? null,
      hrvMs: input.hrvMs ?? null,
      hrvVsBaselinePct: input.hrvVsBaselinePct ?? null,
      restingHr: input.restingHr ?? null,
    },
    load: {
      strainToday: input.whoopStrainToday ?? null,
      strain7dAvg: input.whoopStrain7dAvg ?? null,
      weeklyHardDays: input.weeklyHardSessions,
      hrZones: snapshot.cardio.hrZones ?? { today: null, week: null },
      weeklyCardioMinutes: snapshot.cardio.weeklyMinutes,
      weeklyRunKm: snapshot.cardio.weeklyDistanceKm.run,
      weeklyRideKm: snapshot.cardio.weeklyDistanceKm.ride,
      legStrainPercentile: input.weeklyLegVolumePercentile,
      activeCalories: input.whoopActiveCalories ?? null,
    },
    weight: {
      latestKg: latestWeight,
      trendKgPerWeek: weightTrend,
    },
    wearable: {
      whoopConnected: snapshot.whoopConnected,
      stravaConnected: snapshot.stravaConnected,
      lastSyncAt: snapshot.lastSyncAt,
    },
    recommendations: {
      workout: rec.signals.readiness,
      cardio: rec.signals.readiness,
      recovery: rec.signals.readiness,
    },
    calorieAdjustmentReason: rec.calorieAdjustmentReason ?? null,
    confidence: {
      foodToday: foodConfidence,
      soreness: sorenessConfidence,
      overall: Math.round(overallConfidence * 100) / 100,
    },
  };
}

type TodayMealRow = {
  meal_type: string;
  raw_input_text: string | null;
  calories_best: number;
  protein_best: number;
  fat_best: number;
  carbs_best: number;
};

function formatTodayMealsForChat(meals: TodayMealRow[]): string {
  if (!meals.length) return 'No meals logged today.';
  return meals
    .map((m) => {
      const summary = formatMealSummary(m.raw_input_text, []);
      const macros = `${Math.round(Number(m.calories_best))} kcal · ${Math.round(Number(m.protein_best))}g P · ${Math.round(Number(m.fat_best))}g F · ${Math.round(Number(m.carbs_best))}g C`;
      return `${m.meal_type}: ${summary} (${macros})`;
    })
    .join('\n');
}

function buildNarrative(
  input: RecommendationInput,
  rec: DailyRecommendation,
  profile: AthleteContextProfile,
  whoopDetail: WhoopDayDetail | null,
  todayActivities: TodayActivity[],
  yesterdayActivities: TodayActivity[],
  todayWorkouts: AthleteContext['todayWorkouts'],
  weightTrend: number | null,
  latestWeight: number | null,
  overlays: AthleteContextOverlays,
  todayMeals: TodayMealRow[] = []
): AthleteContextNarrative {
  const { nutrition } = rec;
  const cardio = input.cardio;

  const nutritionLines = [
    `Eaten ${nutrition.caloriesEaten}/${nutrition.caloriesTarget} kcal (${nutrition.caloriesRemaining} left).`,
    `Protein ${nutrition.proteinEaten}/${nutrition.proteinTarget}g (${nutrition.proteinRemaining}g left).`,
  ];
  if (nutrition.fatEaten != null) nutritionLines.push(`Fat ${nutrition.fatEaten}g · Carbs ${nutrition.carbsEaten ?? 0}g`);
  const fiberEaten = (nutrition as { fiberEaten?: number | null }).fiberEaten;
  const fiberTarget = (nutrition as { fiberTarget?: number | null }).fiberTarget;
  if (fiberEaten != null) {
    nutritionLines.push(
      `Fiber ${fiberEaten}g${fiberTarget != null ? ` (target ~${fiberTarget}g)` : ''}`
    );
  }
  if (rec.calorieAdjustmentReason) nutritionLines.push(`Calorie note: ${rec.calorieAdjustmentReason}`);
  nutritionLines.push('', 'Food diary today:', formatTodayMealsForChat(todayMeals));

  const trainingBits = [
    `Recovery band: ${input.recoveryBand}`,
    `Weekly hard days (deduped WHOOP+Strava): ${input.weeklyHardSessions}`,
  ];
  if (input.yesterdayWorkoutType) trainingBits.push(`Yesterday workout type: ${input.yesterdayWorkoutType}`);
  if (cardio?.connected) trainingBits.push(`Unique weekly cardio minutes: ${cardio.weeklyMinutes}`);
  if (todayWorkouts.length) {
    trainingBits.push(
      `Lifts today: ${todayWorkouts.map((w) => `${w.type} ${w.volumeKg}kg vol`).join('; ')}`
    );
  }
  if (latestWeight != null) {
    trainingBits.push(
      `Weight ${Math.round(latestWeight * 10) / 10} kg${weightTrend != null ? ` (${weightTrend > 0 ? '+' : ''}${weightTrend} kg/wk trend)` : ''}`
    );
  }
  if (overlays.progressionNote) trainingBits.push(overlays.progressionNote);

  return {
    athleteProfile: formatAthleteProfile(profile, input),
    nutrition: nutritionLines.join('\n'),
    whoop: formatWhoopBrief(input, whoopDetail),
    strava: formatStravaBrief(cardio),
    activities: formatActivitiesBrief(todayActivities, yesterdayActivities),
    trainingLoad: trainingBits.join('\n'),
    soreness: formatSoreness(input.soreness),
    injuries: formatInjuriesBrief(input),
    signals: formatSignalsForLlm(rec.signals, effectiveTrainingDay(input)),
    memory: overlays.memoryContext,
    recentChat: overlays.recentChat,
    recentDecisions: overlays.recentDecisions,
    progression: overlays.progressionNote,
  };
}

export interface BuildAthleteContextOptions extends AthleteContextOverlays {
  profile?: Partial<AthleteContextProfile>;
  /** Skip getTodayState when caller already loaded state (e.g. Today dashboard). */
  preloadedState?: Awaited<ReturnType<typeof getTodayState>>;
}

/** Build unified athlete context — single recommendation pass, shared across all LLM surfaces. */
export async function buildAthleteContext(
  userId: string,
  date: string,
  options: BuildAthleteContextOptions = {}
): Promise<AthleteContext> {
  const cached = getCachedAthleteContext(userId, date, options);
  if (cached) return cached;

  const yesterday = dateDaysAgo(date, 1);
  const state = options.preloadedState ?? (await getTodayState(userId, date));
  const profileRow = state.profile ?? {
    base_calories_kcal: 0,
    base_protein_g: 0,
    leg_day_calorie_bump: 0,
    sports: [] as string[],
  };

  const [goal, wearableSnapshot, whoopDetail, whoopDetailYesterday, workoutRows, yesterdayWorkoutRows, todayMealRows] =
    await Promise.all([
      queryOne<{ phase_type: string; primary_goal_notes: string | null }>(
        'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
        [userId]
      ),
      getWearableCoachingSnapshot(userId, date),
      getWhoopDayDetail(userId, date),
      getWhoopDayDetail(userId, yesterday),
      query<{
        workout_type: string;
        total_volume_kg: number;
        fatigue_score: number;
        raw_input_text: string | null;
        duration_min: number | null;
        started_at: string | null;
        estimated_calories_kcal: number | null;
      }>(
        `SELECT w.workout_type, w.total_volume_kg, w.fatigue_score, w.raw_input_text, w.duration_min, w.started_at,
                w.estimated_calories_kcal
         FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
         WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY w.started_at ASC`,
        [userId, date]
      ),
      query<{
        workout_type: string;
        total_volume_kg: number;
        fatigue_score: number;
        muscle_groups_json: Record<string, number>;
        tags: string[];
        raw_input_text: string | null;
        duration_min: number | null;
        started_at: string;
      }>(
        `SELECT w.workout_type, w.total_volume_kg, w.fatigue_score, w.muscle_groups_json, w.tags, w.raw_input_text,
                w.duration_min, w.started_at
         FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
         WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY w.started_at ASC`,
        [userId, yesterday]
      ),
      query<TodayMealRow>(
        `SELECT m.meal_type, m.raw_input_text, m.calories_best, m.protein_best, m.fat_best, m.carbs_best
         FROM meals m JOIN daily_logs dl ON dl.id = m.daily_log_id
         WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY m.created_at ASC`,
        [userId, date]
      ),
    ]);

  const profile: AthleteContextProfile = {
    phase: (options.profile?.phase ?? (goal?.phase_type as PhaseType) ?? null) || null,
    goalNotes: options.profile?.goalNotes ?? goal?.primary_goal_notes ?? null,
    constraintLabels:
      options.profile?.constraintLabels ??
      state.injuries.map((i) => `${i.body_area}_${i.status}`),
  };

  const recommendationInput = await buildRecommendationInputFromState(
    userId,
    date,
    state,
    profileRow,
    { activity: options.activity, wearableSnapshot }
  );
  const recommendation = buildDailyRecommendation(recommendationInput);

  const todayActivities = buildTodayActivities({
    loggedWorkouts: workoutRows.map((w) => ({
      workout_type: w.workout_type,
      total_volume_kg: w.total_volume_kg,
      fatigue_score: w.fatigue_score,
      muscle_groups_json: {},
      tags: [],
      raw_input_text: w.raw_input_text,
      duration_min: w.duration_min,
      started_at: w.started_at,
      estimated_calories_kcal: w.estimated_calories_kcal ?? null,
    })),
    stravaSessions: wearableSnapshot.cardioRaw.todaySessions,
    whoopWorkouts: whoopDetail?.workouts ?? [],
    date,
  });

  const yesterdayActivities = buildTodayActivities({
    loggedWorkouts: yesterdayWorkoutRows,
    stravaSessions: wearableSnapshot.cardioRaw.yesterdaySessions,
    whoopWorkouts: whoopDetailYesterday?.workouts ?? [],
    date: yesterday,
  });

  const todayWorkouts = workoutRows.map((w) => ({
    type: w.workout_type,
    volumeKg: Math.round(Number(w.total_volume_kg)),
    fatigue: Number(w.fatigue_score),
    summary: w.raw_input_text,
  }));

  const weightTrend = weightTrendKgPerWeek(state.weights);
  const latestWeight = state.latestWeightKg ?? state.weights[0]?.kg ?? null;
  const topSoreness = Object.entries(state.soreness)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const activeInjuries = state.injuries.filter((i) => i.status === 'active' || i.status === 'monitor');

  const [memoryContext, recentDecisions, progressionNote] = await Promise.all([
    options.memoryContext != null
      ? Promise.resolve(options.memoryContext)
      : loadCoachMemory(userId).then(formatMemoryForLlm),
    options.recentDecisions != null
      ? Promise.resolve(options.recentDecisions)
      : getRecentDecisions(userId).then(formatRecentDecisionsForLlm),
    options.progressionNote !== undefined
      ? Promise.resolve(options.progressionNote)
      : loadTodayProgressionNote(userId, date),
  ]);

  const overlays: AthleteContextOverlays = {
    userQuery: options.userQuery,
    requestType: options.requestType,
    activity: options.activity,
    memoryContext: memoryContext ?? undefined,
    recentChat: options.recentChat,
    recentDecisions: recentDecisions ?? undefined,
    progressionNote: progressionNote ?? undefined,
    foodConfidenceToday: options.foodConfidenceToday,
    sorenessConfidence: options.sorenessConfidence,
  };

  const citeableNumbers = buildCiteableNumbers(recommendationInput, recommendation, weightTrend, latestWeight);
  const facts = buildFacts(recommendationInput, recommendation, wearableSnapshot, weightTrend, latestWeight, overlays);
  const narrative = buildNarrative(
    recommendationInput,
    recommendation,
    profile,
    whoopDetail,
    todayActivities,
    yesterdayActivities,
    todayWorkouts,
    weightTrend,
    latestWeight,
    overlays,
    todayMealRows
  );

  const result: AthleteContext = {
    userId,
    date,
    profile,
    recommendationInput,
    recommendation,
    wearableSnapshot,
    whoopDetail,
    whoopDetailYesterday,
    todayActivities,
    yesterdayActivities,
    todayWorkouts,
    topSoreness,
    activeInjuries,
    facts,
    narrative,
    citeableNumbers,
    overlays,
  };

  if (!options.userQuery && !options.recentChat) {
    setCachedAthleteContext(userId, date, result);
  }

  return result;
}

/** Map unified context to legacy CoachBrief (tests / validators). */
export function athleteContextToCoachBrief(ctx: AthleteContext): CoachBrief {
  const n = ctx.narrative;
  return {
    userQuestion: ctx.overlays.userQuery ?? '',
    requestType: ctx.overlays.requestType ?? 'daily_plan',
    activity: ctx.overlays.activity,
    nutrition: n.nutrition,
    whoop: n.whoop,
    strava: n.strava,
    trainingLoad: `${n.trainingLoad}\n\n${n.activities}`,
    soreness: n.soreness,
    injuries: n.injuries,
    signals: n.signals,
    citeableNumbers: ctx.citeableNumbers,
    memoryContext: n.memory,
    recentChat: n.recentChat,
  };
}

export type AthleteSnapshotMode = 'chat' | 'today' | 'profile';

/** Single formatter for all LLM surfaces — chat, Today brief, profile. */
export function formatAthleteSnapshotForLlm(
  ctx: AthleteContext,
  mode: AthleteSnapshotMode,
  opts?: {
    skipUserQuestion?: boolean;
    skipRecentChat?: boolean;
    contextPrefix?: string;
    todayExtras?: {
      headline: string;
      verdict: string;
      insights: Array<{ type: string; text: string }>;
      cardioGoalMinutes: number;
      whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
    };
  }
): string {
  if (mode === 'today' && opts?.todayExtras) {
    return formatAthleteContextForToday(ctx, opts.todayExtras);
  }
  const base = formatAthleteContextForChat(ctx, {
    skipUserQuestion: opts?.skipUserQuestion,
    skipRecentChat: opts?.skipRecentChat,
  });
  if (opts?.contextPrefix) {
    return `${opts.contextPrefix}\n\n${base}`;
  }
  return base;
}

/** Readable coach chat prompt from unified context. */
export function formatAthleteContextForChat(
  ctx: AthleteContext,
  opts?: { skipUserQuestion?: boolean; skipRecentChat?: boolean }
): string {
  const n = ctx.narrative;
  const overlays = ctx.overlays;
  const sections: string[] = [];

  if (!opts?.skipUserQuestion) {
    sections.push(
      '## User question',
      overlays.userQuery ?? '(dashboard context)',
      `(intent: ${overlays.requestType ?? 'daily_plan'}${overlays.activity ? `, activity: ${overlays.activity}` : ''})`,
      ''
    );
  }

  sections.push(
    '## Athlete profile',
    n.athleteProfile,
    '',
    '## Nutrition',
    n.nutrition,
    '',
    '## WHOOP',
    n.whoop ?? 'Not connected.',
    '',
    '## Strava cardio',
    n.strava ?? 'Not connected.',
    '',
    '## Activities (logged + wearables)',
    n.activities,
    '',
    '## Training load',
    n.trainingLoad,
    '',
    '## Soreness',
    n.soreness,
    '',
    '## Injuries',
    n.injuries,
    '',
    '## Signals (computed facts — you judge training and nutrition from these + data above)',
    n.signals,
    '',
    '## Citeable numbers (cite ONLY these key:value pairs)',
    ...Object.entries(ctx.citeableNumbers).map(([k, v]) => `${k}: ${v}`),
  );

  if (n.memory ?? ctx.overlays.memoryContext) {
    sections.push(
      '',
      '## Athlete memory (week-over-week — update via memory_updates when needed)',
      n.memory ?? ctx.overlays.memoryContext!
    );
  }
  if (!opts?.skipRecentChat && n.recentChat) {
    sections.push('', '## Recent chat (continuity)', n.recentChat);
  }
  if (n.recentDecisions) {
    sections.push('', '## Recent coach decisions', n.recentDecisions);
  }
  if (n.progression) {
    sections.push('', '## Latest lift progression', n.progression);
  }

  return sections.join('\n');
}

/** Token-efficient context for coach LLM — same facts, fewer section headers. */
export function formatAthleteContextCompact(
  ctx: AthleteContext,
  opts?: { skipRecentChat?: boolean }
): string {
  const n = ctx.narrative;
  const f = ctx.facts;
  const lines = [
    `Profile: ${n.athleteProfile.split('\n')[0]}`,
    `Phase ${ctx.profile.phase} · ${f.dayType} · readiness ${f.readiness}`,
    n.nutrition,
    n.signals,
  ];
  if (n.whoop) lines.push(`WHOOP: ${n.whoop.split('\n')[0]}`);
  if (n.soreness !== 'No soreness logged today.') lines.push(`Soreness: ${n.soreness}`);
  if (n.injuries !== 'No active injuries.') lines.push(`Injuries: ${n.injuries}`);
  if (n.memory ?? ctx.overlays.memoryContext) {
    lines.push(`Memory: ${(n.memory ?? ctx.overlays.memoryContext)!.split('\n')[0]}`);
  }
  if (!opts?.skipRecentChat && n.recentChat) {
    lines.push(`Recent chat:\n${n.recentChat}`);
  }
  lines.push(
    'Citeable numbers:',
    ...Object.entries(ctx.citeableNumbers)
      .slice(0, 14)
      .map(([k, v]) => `${k}: ${v}`)
  );
  return lines.join('\n');
}

/** Minimal athlete context for open conversation — memory and vibe, not full rules dump. */
export function formatAthleteSnapshotLight(ctx: AthleteContext): string {
  const f = ctx.facts;
  const lines = [
    `Phase: ${ctx.profile.phase} · Goal: ${ctx.profile.goalNotes}`,
    `Today snapshot: ${f.nutrition.caloriesEaten}/${f.nutrition.caloriesTarget} kcal eaten · recovery ${f.recovery.band}${
      f.recovery.sleepHours != null ? ` · ${f.recovery.sleepHours}h sleep` : ''
    }`,
  ];
  if (ctx.activeInjuries.length) {
    lines.push(
      `Active constraints: ${ctx.activeInjuries.map((i) => `${i.body_area} (${i.status})`).join(', ')}`
    );
  }
  if (ctx.narrative.memory ?? ctx.overlays.memoryContext) {
    lines.push(`Memory: ${(ctx.narrative.memory ?? ctx.overlays.memoryContext)!}`);
  }
  lines.push(
    '(Do not invent fitness numbers. If they ask for macros or clearance, tell them to ask directly or you will use diary data.)'
  );
  return lines.join('\n');
}

/** Readable Today brief prompt from unified context. */
export function formatAthleteContextForToday(
  ctx: AthleteContext,
  extras: {
    headline: string;
    verdict: string;
    insights: Array<{ type: string; text: string }>;
    cardioGoalMinutes: number;
    whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
  }
): string {
  const f = ctx.facts;
  const n = ctx.narrative;
  const lines: string[] = [
    '## Today',
    `Date: ${ctx.date}`,
    `Verdict: ${extras.verdict}`,
    `Day type: ${f.dayType}`,
    `Recovery band: ${f.recovery.band}`,
    `Readiness posture: ${extras.verdict}`,
    '',
    '## Athlete profile',
    n.athleteProfile,
    '',
    '## Nutrition',
    n.nutrition,
    `Meals logged: ${f.nutrition.mealCount}`,
    '',
    '## WHOOP',
    n.whoop ?? 'Not connected.',
    '',
    '## Strava',
    n.strava ?? 'Not connected.',
    '',
    '## Activities',
    n.activities,
    '',
    '## Training load',
    n.trainingLoad,
    `Hard days (7d): ${f.load.weeklyHardDays}`,
    `Cardio minutes (7d): ${f.load.weeklyCardioMinutes} (goal ${extras.cardioGoalMinutes})`,
    `${f.load.weeklyRunKm} km run · ${f.load.weeklyRideKm} km ride`,
    '',
    '## Signals',
    n.signals,
    '',
    '## Context flags',
    extras.insights.length
      ? extras.insights.map((i) => `[${i.type}] ${i.text}`).join('\n')
      : 'None',
    '',
    '## Constraints',
    ctx.activeInjuries.length
      ? ctx.activeInjuries.map((i) => `${i.body_area} (${i.status})`).join(', ')
      : 'None',
    ctx.topSoreness.length
      ? `Soreness: ${ctx.topSoreness.map(([m, s]) => `${m} ${s}/10`).join(', ')}`
      : '',
  ];

  if (extras.whoopTrend?.length) {
    const trend = extras.whoopTrend
      .map((d) => `${d.date}: ${d.recovery ?? 'n/a'}% recovery, strain ${d.strain ?? 'n/a'}`)
      .join('; ');
    lines.push('', `7-day trend: ${trend}`);
  }

  if (n.memory) {
    lines.push('', '## Athlete memory', n.memory);
  }
  if (n.recentDecisions) {
    lines.push('', '## Recent coach decisions', n.recentDecisions);
  }
  if (n.progression) {
    lines.push('', '## Latest lift progression', n.progression);
  }

  lines.push(
    '',
    '## Citeable numbers',
    ...Object.entries(ctx.citeableNumbers).map(([k, v]) => `${k}: ${v}`)
  );

  return lines.filter(Boolean).join('\n');
}

/** Readable weekly review prompt from unified context + aggregated metrics. */
export function formatAthleteContextForWeekly(
  ctx: AthleteContext,
  metrics: Record<string, unknown>
): string {
  const n = ctx.narrative;
  const sections = [
    '## Athlete state (current)',
    n.athleteProfile,
    '',
    '## Training load',
    n.trainingLoad,
    '',
    '## Activities',
    n.activities,
    '',
    '## Nutrition (today)',
    n.nutrition,
    '',
    '## Recovery',
    n.whoop ?? 'Not connected.',
    '',
    '## Constraints',
    n.injuries,
    n.soreness,
    '',
    '## Readiness',
    n.signals,
    '',
    buildWeeklyLlmContext(metrics),
  ];

  if (n.memory) {
    sections.push('', '## Athlete memory', n.memory);
  }
  if (n.recentDecisions) {
    sections.push('', '## Recent coach decisions', n.recentDecisions);
  }
  if (n.progression) {
    sections.push('', '## Latest lift progression', n.progression);
  }

  return sections.join('\n');
}
