import type { DayType, PhaseType, CardioSession } from '@ai-fitness-os/shared';
import { underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { getTodayState } from './ledger';
import { buildAthleteContext } from './athlete-context';
import { pickDisplayMemoryLine, loadCoachMemory } from './coach-memory';
import { getWearableWeek } from './wearable-coaching';
import { buildDailyRecommendation } from './recommendation-engine';
import { buildChatSuggestions } from './ui-context';
import { formatCardioSummary } from './cardio-context';
import { WHOOP_SCALES, buildTimeGreeting, weeklyCardioGoalMinutes, weeklyCardioGoalNote } from './ui-context';
import { toIsoDateString } from '../utils/dates';
import { formatMealSummary } from './meal-display';
import { getWhoopTrendExtrasByDates } from './whoop-detail';
import { generateTodayCoachBrief, athleteContextToTodayBriefInput, rulesFallbackBrief } from './today-insights-llm';
import { computeEnergyBalance } from './energy-balance';
import { buildCalorieBurnSummary } from './calorie-burn';
import { enrichActivitiesForDate } from './training-dashboard';

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildContextInsights(input: {
  illnessFlag: boolean;
  activeInjuries: Array<{ body_area: string }>;
  topSoreness: Array<{ muscle: string; score: number }>;
}): Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }> {
  const insights: Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }> = [];
  if (input.illnessFlag) {
    insights.push({ type: 'warn', text: 'Illness flagged. Back off training today' });
  }
  for (const injury of input.activeInjuries) {
    insights.push({
      type: 'block',
      text: `${underscoreToSpace(injury.body_area)} injury active`,
    });
  }
  for (const s of input.topSoreness.filter((x) => x.score >= 7)) {
    insights.push({ type: 'warn', text: `${underscoreToSpace(s.muscle)} soreness ${s.score}/10` });
  }
  return insights;
}

function buildHeadline(
  rec: ReturnType<typeof buildDailyRecommendation>,
  userName: string | null
): string {
  const name = userName ? `${userName.split(' ')[0]}, ` : '';
  const whoop = rec.signals.whoopRecoveryPct;
  const whoopBit = whoop != null ? `WHOOP ${Math.round(whoop)}%` : '';
  return `${name}${whoopBit ? `${whoopBit} · ` : ''}${rec.signals.readiness} day`.trim();
}

export async function buildTodayDashboard(
  userId: string,
  date: string,
  options?: { briefMode?: 'full' | 'fast' }
) {
  const state = await getTodayState(userId, date);
  const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] };

  const [user, goal, mealRows, workoutRows, chatSuggestions, whoopWeek, athleteCtx, coachMemory] = await Promise.all([
    queryOne<{ name: string; onboarding_completed_at: string | null; timezone: string }>(
      'SELECT name, onboarding_completed_at, timezone FROM users WHERE id = $1',
      [userId]
    ),
    queryOne<{
      phase_type: string;
      target_weight_kg: string | null;
      primary_goal_notes: string | null;
      end_date: string | null;
    }>(
      'SELECT phase_type, target_weight_kg, primary_goal_notes, end_date FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    query<{
      id: string;
      meal_type: string;
      raw_input_text: string | null;
      calories_best: number;
      protein_best: number;
      fat_best: number;
      carbs_best: number;
      confidence: number;
      created_at: string;
    }>(
      `SELECT m.id, m.meal_type, m.raw_input_text, m.calories_best, m.protein_best, m.fat_best, m.carbs_best, m.confidence, m.created_at
       FROM meals m JOIN daily_logs dl ON dl.id = m.daily_log_id
       WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY m.created_at ASC`,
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
              w.duration_min, w.started_at, w.estimated_calories_kcal
       FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
       WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY w.started_at ASC`,
      [userId, date]
    ),
    buildChatSuggestions(userId),
    getWearableWeek(userId, date, 7),
    buildAthleteContext(userId, date, {
      preloadedState: state,
      profile: {
        phase: null,
        goalNotes: null,
        constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
      },
    }),
    loadCoachMemory(userId),
  ]);

  const rec = athleteCtx.recommendation;
  const recInput = athleteCtx.recommendationInput;
  const wearableSnapshot = athleteCtx.wearableSnapshot;
  const wearable = wearableSnapshot.today;
  const cardio = wearableSnapshot.cardio;
  const whoopDetail = athleteCtx.whoopDetail;
  const todayActivities = athleteCtx.todayActivities;
  const yesterdayActivities = athleteCtx.yesterdayActivities;
  const yesterdayDate = (() => {
    const d = new Date(date + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  })();
  const [todayActivitiesDetailed, yesterdayActivitiesDetailed] = await Promise.all([
    enrichActivitiesForDate(userId, date, todayActivities),
    yesterdayActivities.length > 0
      ? enrichActivitiesForDate(userId, yesterdayDate, yesterdayActivities)
      : Promise.resolve([]),
  ]);
  const weightTrend = athleteCtx.facts.weight.trendKgPerWeek;
  const latestWeight = athleteCtx.facts.weight.latestKg;
  const topSoreness = athleteCtx.topSoreness;
  const activeInjuries = athleteCtx.activeInjuries;

  const insights = buildContextInsights({
    illnessFlag: recInput.illnessFlag ?? false,
    activeInjuries,
    topSoreness: topSoreness.map(([muscle, score]) => ({ muscle, score })),
  });
  const headline = buildHeadline(rec, user?.name ?? null);

  const whoopWeekReversed = [...whoopWeek].reverse();
  const whoopTrendExtras = await getWhoopTrendExtrasByDates(
    userId,
    whoopWeekReversed.map((d) => toIsoDateString(d.metricDate))
  );
  const whoopTrend = whoopWeekReversed.map((d) => {
    const dateStr = toIsoDateString(d.metricDate);
    const extras = whoopTrendExtras.get(dateStr);
    return {
      date: dateStr,
      recovery: numOrNull(d.recoveryScore),
      strain: numOrNull(d.strainScore),
      sleepStages: extras?.sleepStages ?? null,
      workouts: extras?.workouts ?? [],
    };
  });

  const sports = profile.sports ?? [];
  const cardioGoalMinutes = weeklyCardioGoalMinutes(sports);
  const cardioGoalNote = weeklyCardioGoalNote(sports);
  athleteCtx.profile.phase = (goal?.phase_type as PhaseType) ?? athleteCtx.profile.phase;

  const mealItemRows =
    mealRows.length > 0
      ? await query<{ meal_id: string; display_name: string }>(
          `SELECT meal_id, display_name FROM meal_items WHERE meal_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
          [mealRows.map((m) => m.id)]
        )
      : [];
  const itemNamesByMeal = new Map<string, string[]>();
  for (const row of mealItemRows) {
    const list = itemNamesByMeal.get(row.meal_id) ?? [];
    list.push(row.display_name);
    itemNamesByMeal.set(row.meal_id, list);
  }
  athleteCtx.profile.goalNotes = goal?.primary_goal_notes ?? athleteCtx.profile.goalNotes;

  const whoopBurnSoFar = numOrNull(wearable?.activeCalories);
  const calorieBurn = buildCalorieBurnSummary({
    whoopTotalKcal: whoopBurnSoFar,
    whoopConnected: wearableSnapshot.whoopConnected,
    activities: todayActivities,
    logDate: date,
    timezone: user?.timezone ?? 'UTC',
  });

  const partial = {
    date,
    greeting: buildTimeGreeting(user?.name ?? null, new Date(date + 'T12:00:00')),
    onboardingComplete: Boolean(user?.onboarding_completed_at),
    user: {
      name: user?.name ?? null,
      phase: goal?.phase_type ?? null,
      targetWeightKg: goal?.target_weight_kg != null ? Number(goal.target_weight_kg) : null,
      sports,
    },
    headline,
    verdict: rec.readiness,
    dayType: (state.dailyLog?.day_type ?? 'upper') as DayType,
    recoveryBand: recInput.recoveryBand,
    targets: rec.targets,
    calorieAdjustmentReason: rec.calorieAdjustmentReason ?? null,
    nutrition: {
      ...rec.nutrition,
      fatEaten: rec.nutrition.fatEaten,
      carbsEaten: rec.nutrition.carbsEaten,
      meals: mealRows.map((m) => ({
        mealType: m.meal_type,
        summary: formatMealSummary(m.raw_input_text, itemNamesByMeal.get(m.id) ?? []),
        calories: Math.round(Number(m.calories_best)),
        protein: Math.round(Number(m.protein_best) * 10) / 10,
        confidence: Math.round(Number(m.confidence) * 100),
        loggedAt: m.created_at,
      })),
    },
    readiness: {
      recoveryBand: recInput.recoveryBand,
      sleepHours: recInput.sleepHours,
      manualEnergy: recInput.manualEnergy,
      illnessFlag: recInput.illnessFlag ?? false,
      hrvMs: recInput.hrvMs,
      hrvVsBaselinePct: recInput.hrvVsBaselinePct,
      restingHr: recInput.restingHr,
      whoopRecoveryPct: recInput.whoopRecoveryPct,
      whoopSleepScore: recInput.whoopSleepScore,
    },
    load: {
      strainToday: recInput.whoopStrainToday,
      strain7dAvg: recInput.whoopStrain7dAvg,
      weeklyHardDays: recInput.weeklyHardSessions,
      hrZones: cardio.hrZones ?? { today: null, week: null },
      weeklyCardioMinutes: cardio.weeklyMinutes,
      weeklyCardioGoalMinutes: cardioGoalMinutes,
      weeklyCardioGoalNote: cardioGoalNote,
      weeklyRunKm: cardio.weeklyDistanceKm.run,
      weeklyRideKm: cardio.weeklyDistanceKm.ride,
      legStrainPercentile: recInput.weeklyLegVolumePercentile,
      activeCalories: numOrNull(wearable?.activeCalories),
      activeCalorieReference: rec.targets.caloriesKcal > 0 ? Math.round(rec.targets.caloriesKcal * 0.35) : null,
    },
    training: {
      todayWorkouts: workoutRows.map((w) => ({
        type: w.workout_type,
        volumeKg: Math.round(Number(w.total_volume_kg)),
        fatigue: Number(w.fatigue_score),
        tags: w.tags ?? [],
        summary: w.raw_input_text,
        topMuscles: Object.entries(w.muscle_groups_json ?? {})
          .sort((a, b) => Number(b[1]) - Number(a[1]))
          .slice(0, 3)
          .map(([k]) => underscoreToSpace(k)),
      })),
      todayActivities,
      yesterdayActivities,
      todayActivitiesDetailed,
      yesterdayActivitiesDetailed,
      yesterdayType: state.yesterdayWorkout?.workout_type ?? null,
    },
    weight: {
      latestKg: latestWeight,
      trendKgPerWeek: weightTrend,
    },
    insights,
    recommendations: {
      workout: rec.workoutRecommendation,
      cardio: rec.cardioRecommendation,
      recovery: rec.recoveryRecommendation,
    },
    soreness: state.soreness,
    topSoreness,
    injuries: state.injuries,
    activeInjuries,
    chatSuggestions,
    wearable: {
      source: wearable?.source ?? 'whoop',
      recoveryScore: numOrNull(wearable?.recoveryScore),
      strainScore: numOrNull(wearable?.strainScore),
      sleepScore: numOrNull(wearable?.sleepScore),
      sleepHours:
        wearable?.sleepMin != null ? Math.round((Number(wearable.sleepMin) / 60) * 10) / 10 : null,
      hrvMs: numOrNull(wearable?.hrvMs),
      restingHr: numOrNull(wearable?.restingHr),
      activeCalories: numOrNull(wearable?.activeCalories),
      whoopConnected: wearableSnapshot.whoopConnected,
      lastSyncAt: wearableSnapshot.lastSyncAt,
      weeklyHardSessions: recInput.weeklyHardSessions,
      strain7dAvg: recInput.whoopStrain7dAvg ?? null,
      trend: whoopTrend,
    },
    cardio: cardio.connected
      ? {
          connected: true,
          lastSyncAt: cardio.lastSyncAt,
          weeklyMinutes: cardio.weeklyMinutes,
          weeklyDistanceKm: cardio.weeklyDistanceKm,
          weeklyAvgHr: cardio.weeklyAvgHr,
          hardSessionDays7d: cardio.hardSessionDays7d,
          todaySessions: cardio.todaySessions.map((s: CardioSession) => ({
            ...s,
            summary: formatCardioSummary(s),
          })),
          lastSession: cardio.lastSession
            ? { ...cardio.lastSession, summary: formatCardioSummary(cardio.lastSession) }
            : null,
          hoursSinceLastHard: cardio.hoursSinceLastHardCardio,
          overlapMinutesWithWhoop: cardio.overlapMinutesWithWhoop ?? 0,
        }
      : { connected: false },
    whoopScales: WHOOP_SCALES,
    whoopDetail: whoopDetail
      ? {
          sleepStages: whoopDetail.sleepStages,
          workouts: whoopDetail.workouts,
          activeCalories: whoopDetail.activeCalories,
        }
      : null,
    energyBalance: computeEnergyBalance({
      today: date,
      caloriesEaten: rec.nutrition.caloriesEaten,
      caloriesTarget: rec.nutrition.caloriesTarget,
      whoopBurnKcal: whoopBurnSoFar,
      baselineBurnExtrapolatedKcal: calorieBurn.projection?.baselineExtrapolatedKcal ?? null,
      baselineBurnProjectedKcal: calorieBurn.projection?.baselineProjectedKcal ?? null,
      activityBurnKcal: calorieBurn.activitiesTotalKcal > 0 ? calorieBurn.activitiesTotalKcal : null,
      whoopConnected: wearableSnapshot.whoopConnected,
      phase: goal?.phase_type ?? null,
      proteinEaten: rec.nutrition.proteinEaten,
      proteinTarget: rec.nutrition.proteinTarget,
      currentWeightKg: latestWeight,
      targetWeightKg: goal?.target_weight_kg != null ? Number(goal.target_weight_kg) : null,
      targetDate: goal?.end_date != null ? toIsoDateString(goal.end_date) : null,
    }),
    calorieBurn,
  };

  const briefMeals = mealRows.map((m) => ({
    mealType: m.meal_type,
    summary: formatMealSummary(m.raw_input_text, itemNamesByMeal.get(m.id)),
    calories: Math.round(Number(m.calories_best)),
    protein: Math.round(Number(m.protein_best) * 10) / 10,
    fat: Math.round(Number(m.fat_best) * 10) / 10,
    carbs: Math.round(Number(m.carbs_best) * 10) / 10,
  }));
  const briefExtras = {
    headline,
    verdict: rec.readiness,
    insights,
    cardioGoalMinutes,
    whoopTrend,
    userName: user?.name ?? null,
    meals: briefMeals,
  };

  const coachBrief =
    options?.briefMode === 'fast'
      ? rulesFallbackBrief(
          athleteContextToTodayBriefInput(athleteCtx, briefExtras),
          athleteCtx,
          whoopTrend
        )
      : await generateTodayCoachBrief(userId, athleteCtx, briefExtras);
  return {
    ...partial,
    coachBrief,
    athleteFacts: athleteCtx.facts,
    athleteSnippets: {
      progression: athleteCtx.narrative.progression ?? null,
      memoryLine: pickDisplayMemoryLine(coachMemory),
    },
  };
}
