import type { DayType, RuleResult } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { getTodayState } from './ledger';
import { buildRecommendationInputFromState, getWearableCoachingSnapshot, getWearableWeek } from './wearable-coaching';
import { buildDailyRecommendation } from './recommendation-engine';
import { buildChatSuggestions } from './ui-context';
import { formatCardioSummary } from './cardio-context';
import { weightTrendKgPerWeek } from './calculations';
import { WHOOP_SCALES, buildTimeGreeting, weeklyCardioGoalMinutes } from './ui-context';
import { toIsoDateString } from '../utils/dates';
import { getWhoopDayDetail } from './whoop-detail';
import { generateTodayCoachBrief } from './today-insights-llm';
import { buildTodayActivities } from './today-activities';

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const BLOCK_LABELS: Record<string, string> = {
  all_training: 'All training blocked',
  running: 'No running',
  sprints: 'No sprints',
  jumping: 'No jumping',
  pickleball: 'No pickleball',
  high_volume_legs: 'No heavy leg volume',
  high_intensity_cardio: 'No high-intensity cardio',
  heavy_grip: 'No heavy gripping',
  heavy_deadlift: 'No heavy deadlifts',
  pullups: 'No pull-ups',
};

function rulesToInsights(rules: RuleResult): Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }> {
  const insights: Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }> = [];

  for (const b of rules.hardBlocks) {
    insights.push({ type: 'block', text: BLOCK_LABELS[b] ?? b.replace(/_/g, ' ') });
  }
  for (const c of rules.softCaps) {
    insights.push({ type: 'cap', text: c.replace(/_/g, ' ') });
  }
  for (const w of rules.warnings) {
    insights.push({ type: 'warn', text: w });
  }
  for (const s of rules.suggestions) {
    insights.push({ type: 'suggest', text: s });
  }

  return insights;
}

function buildHeadline(
  rec: ReturnType<typeof buildDailyRecommendation>,
  recInput: Awaited<ReturnType<typeof buildRecommendationInputFromState>>,
  userName: string | null
): string {
  const name = userName ? `${userName.split(' ')[0]}, ` : '';

  if (rec.rules.decision === 'rest_only') {
    return `${name}Rest day. Easy movement and recovery only.`;
  }
  if (recInput.illnessFlag) {
    return `${name}Illness logged. No training today.`;
  }
  if (recInput.whoopRecoveryPct != null && recInput.whoopRecoveryPct < 34) {
    return `${name}WHOOP recovery ${Math.round(recInput.whoopRecoveryPct)}%. Protect intensity today.`;
  }
  const hour = recInput.date.getHours();
  if (rec.nutrition.proteinRemaining > 50 && hour >= 18) {
    return `${name}${Math.round(rec.nutrition.proteinRemaining)}g protein still needed tonight`;
  }
  if (rec.rules.decision === 'blocked') {
    return `${name}Activity limits active. Check constraints below.`;
  }
  if (recInput.whoopRecoveryPct != null && recInput.whoopRecoveryPct >= 67) {
    const pct = Math.round(recInput.whoopRecoveryPct);
    return `${name}Recovery ${pct}%. ${rec.workoutRecommendation}`;
  }
  return `${name}${rec.workoutRecommendation}`;
}

export async function buildTodayDashboard(userId: string, date: string) {
  const state = await getTodayState(userId, date);
  const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] };

  const [user, goal, mealRows, workoutRows, chatSuggestions, wearableSnapshot, whoopWeek] = await Promise.all([
    queryOne<{ name: string; onboarding_completed_at: string | null }>(
      'SELECT name, onboarding_completed_at FROM users WHERE id = $1',
      [userId]
    ),
    queryOne<{ phase_type: string; target_weight_kg: string | null }>(
      'SELECT phase_type, target_weight_kg FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    query<{
      meal_type: string;
      raw_input_text: string | null;
      calories_best: number;
      protein_best: number;
      fat_best: number;
      carbs_best: number;
      confidence: number;
      created_at: string;
    }>(
      `SELECT m.meal_type, m.raw_input_text, m.calories_best, m.protein_best, m.fat_best, m.carbs_best, m.confidence, m.created_at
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
              w.duration_min, w.started_at
       FROM workouts w JOIN daily_logs dl ON dl.id = w.daily_log_id
       WHERE dl.user_id = $1 AND dl.log_date = $2 ORDER BY w.started_at ASC`,
      [userId, date]
    ),
    buildChatSuggestions(userId),
    getWearableCoachingSnapshot(userId, date),
    getWearableWeek(userId, date, 7),
  ]);

  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);
  const wearable = wearableSnapshot.today;
  const cardio = wearableSnapshot.cardio;
  const weightTrend = weightTrendKgPerWeek(state.weights);
  const latestWeight = state.weights[0]?.kg ?? null;

  const insights = rulesToInsights(rec.rules);
  const headline = buildHeadline(rec, recInput, user?.name ?? null);

  const whoopTrend = [...whoopWeek].reverse().map((d) => ({
    date: toIsoDateString(d.metricDate),
    recovery: numOrNull(d.recoveryScore),
    strain: numOrNull(d.strainScore),
  }));

  const topSoreness = Object.entries(state.soreness)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const activeInjuries = state.injuries.filter((i) => i.status === 'active' || i.status === 'monitor');
  const sports = profile.sports ?? [];
  const cardioGoalMinutes = weeklyCardioGoalMinutes(sports);
  const whoopDetail = await getWhoopDayDetail(userId, date);

  const todayActivities = buildTodayActivities({
    loggedWorkouts: workoutRows,
    stravaSessions: wearableSnapshot.cardioRaw.todaySessions,
    whoopWorkouts: whoopDetail?.workouts ?? [],
    date,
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
    verdict: rec.rules.decision,
    dayType: (state.dailyLog?.day_type ?? 'rest') as DayType,
    recoveryBand: recInput.recoveryBand,
    targets: rec.targets,
    calorieAdjustmentReason: rec.calorieAdjustmentReason ?? null,
    nutrition: {
      ...rec.nutrition,
      fatEaten: rec.nutrition.fatEaten,
      carbsEaten: rec.nutrition.carbsEaten,
      meals: mealRows.map((m) => ({
        mealType: m.meal_type,
        summary: m.raw_input_text,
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
      weeklyCardioMinutes: cardio.weeklyMinutes,
      weeklyCardioGoalMinutes: cardioGoalMinutes,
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
          .map(([k]) => k.replace(/_/g, ' ')),
      })),
      todayActivities,
      yesterdayType: state.yesterdayWorkout?.workout_type ?? null,
    },
    weight: {
      latestKg: latestWeight,
      trendKgPerWeek: weightTrend,
    },
    insights,
    rules: rec.rules,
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
          todaySessions: cardio.todaySessions.map((s) => ({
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
  };

  const coachBrief = await generateTodayCoachBrief(userId, partial, whoopDetail);
  return { ...partial, coachBrief };
}
