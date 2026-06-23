import type { DayType, PlannedTargets, RecoveryBand, RuleResult, CardioSnapshot, WearableDailyMetrics } from '@ai-fitness-os/shared';
import { evaluateRules, type RulesInput } from './rules-engine';
import { applyTargets, sumMealMacros, weightTrendKgPerWeek } from './calculations';
import { strainCalorieAdjustment } from './wearable-coaching';
import { formatCardioSummary, isHardCardioSession, isRunSport } from './cardio-context';
import { whoopCapturedRecentHardLoad } from './wearable-dedup';

export interface RecommendationInput {
  userId: string;
  date: Date;
  dayType: DayType;
  baseCalories: number;
  baseProtein: number;
  legDayBump: number;
  meals: Array<{ calories_best: number; protein_best: number; fat_best?: number; carbs_best?: number }>;
  soreness: Record<string, number>;
  injuries: Array<{
    bodyArea: string;
    status: string;
    restrictedMovements: string[];
    restrictedActivities: string[];
    painThresholdBlock: number;
  }>;
  recoveryBand: RecoveryBand;
  sleepHours: number | null;
  hrvVsBaselinePct: number | null;
  manualEnergy: number | null;
  illnessFlag: boolean;
  weightHistory: Array<{ date: Date; kg: number }>;
  weeklyCalorieAvgs: number[];
  calorieTargetBase: number;
  weeklyLegVolumePercentile: number | null;
  weeklyHardSessions: number;
  legDomsHigh: boolean;
  yesterdayWorkoutType: string | null;
  activity?: string;
  fatTarget?: number;
  achillesPain?: number;
  whoopRecoveryPct?: number | null;
  whoopStrainToday?: number | null;
  whoopStrain7dAvg?: number | null;
  whoopSleepScore?: number | null;
  restingHr?: number | null;
  hrvMs?: number | null;
  whoopConnected?: boolean;
  stravaConnected?: boolean;
  whoopActiveCalories?: number | null;
  cardio?: CardioSnapshot | null;
  whoopWeek?: WearableDailyMetrics[];
}

export interface DailyRecommendation {
  targets: PlannedTargets;
  nutrition: ReturnType<typeof applyTargets>;
  rules: RuleResult;
  workoutRecommendation: string;
  cardioRecommendation: string;
  recoveryRecommendation: string;
  activityVerdict: RuleResult['decision'];
  calorieAdjustmentReason?: string;
}

export function determineDayType(
  plannedWorkout: string | null,
  completedWorkoutMuscles: string[]
): DayType {
  const legMuscles = ['quads', 'hamstrings', 'glutes', 'calves'];
  if (completedWorkoutMuscles.some((m) => legMuscles.includes(m))) return 'leg';
  if (plannedWorkout?.includes('leg')) return 'leg';
  if (plannedWorkout?.includes('sport') || plannedWorkout?.includes('pickleball')) return 'sport';
  if (plannedWorkout === 'rest' || plannedWorkout === null) return 'rest';
  return 'upper';
}

export function selectCalorieTarget(
  dayType: DayType,
  baseCalories: number,
  legDayBump: number,
  weightTrend: number | null,
  strainToday?: number | null,
  recoveryPct?: number | null
): { calories: number; reason?: string } {
  let calories = baseCalories;
  const reasons: string[] = [];

  if (dayType === 'leg') {
    calories += legDayBump;
    reasons.push(`Leg day +${legDayBump} kcal`);
  } else if (dayType === 'rest') {
    calories = Math.max(baseCalories - 100, baseCalories);
  }

  const strainBump = strainCalorieAdjustment(strainToday ?? null, recoveryPct ?? null);
  if (strainBump > 0) {
    calories += strainBump;
    reasons.push(`WHOOP strain +${strainBump} kcal`);
  }

  if (weightTrend != null) {
    if (weightTrend < -0.4) {
      calories += 100;
      reasons.push('Weight trending down this week, +100 kcal on target');
    } else if (weightTrend > 0.3) {
      calories -= 100;
      reasons.push('Weight trending up this week, -100 kcal on target');
    }
  }

  return { calories, reason: reasons.length ? reasons.join('; ') : undefined };
}

export function buildDailyRecommendation(input: RecommendationInput): DailyRecommendation {
  const weightTrend = weightTrendKgPerWeek(input.weightHistory);
  const { calories, reason } = selectCalorieTarget(
    input.dayType,
    input.baseCalories,
    input.legDayBump,
    weightTrend,
    input.whoopStrainToday,
    input.whoopRecoveryPct
  );

  const proteinG = input.dayType === 'leg' ? input.baseProtein + 10 : input.baseProtein;
  const nutritionPartial = sumMealMacros(input.meals);
  const nutrition = applyTargets(nutritionPartial, calories, proteinG);

  const weeklyAvg =
    input.weeklyCalorieAvgs.length > 0
      ? Math.round(input.weeklyCalorieAvgs.reduce((a, b) => a + b, 0) / input.weeklyCalorieAvgs.length)
      : null;

  const rules = evaluateRules({
    activity: input.activity,
    soreness: input.soreness,
    injuries: input.injuries.map((i) => ({
      bodyArea: i.bodyArea,
      status: i.status as 'active' | 'healed' | 'monitor',
      restrictedMovements: i.restrictedMovements,
      restrictedActivities: i.restrictedActivities,
      painThresholdBlock: i.painThresholdBlock,
    })),
    recoveryBand: input.recoveryBand,
    sleepHours: input.sleepHours,
    hrvVsBaselinePct: input.hrvVsBaselinePct,
    proteinRemaining: nutrition.proteinRemaining,
    proteinEaten: nutrition.proteinEaten,
    proteinTarget: nutrition.proteinTarget,
    fatEaten: nutritionPartial.fatEaten,
    fatTarget: input.fatTarget ?? Math.round(calories * 0.25 / 9),
    caloriesRemaining: nutrition.caloriesRemaining,
    weeklyCalorieAvg: weeklyAvg,
    calorieTarget: input.calorieTargetBase,
    weightTrendKgPerWeek: weightTrend,
    legDomsHigh: input.legDomsHigh,
    weeklyLegVolumePercentile: input.weeklyLegVolumePercentile,
    weeklyHardSessions: input.weeklyHardSessions,
    illnessFlag: input.illnessFlag,
    hourOfDay: input.date.getHours(),
    achillesPain: input.achillesPain ?? input.soreness.achilles ?? 0,
    whoopRecoveryPct: input.whoopRecoveryPct ?? null,
    whoopStrainToday: input.whoopStrainToday ?? null,
    whoopStrain7dAvg: input.whoopStrain7dAvg ?? null,
    restingHr: input.restingHr ?? null,
    hrvMs: input.hrvMs ?? null,
    hoursSinceHardCardio: input.cardio?.hoursSinceLastHardCardio ?? null,
    weeklyCardioMinutes: input.cardio?.weeklyMinutes ?? null,
    recentHardRun: input.cardio?.lastHardSession != null && isRunSport(input.cardio.lastHardSession.sport),
    bothWearablesConnected: Boolean(input.whoopConnected && input.stravaConnected),
    whoopCapturedRecentHardLoad:
      input.whoopConnected && input.stravaConnected
        ? whoopCapturedRecentHardLoad(
            input.whoopWeek ?? [],
            input.date.toISOString().split('T')[0]
          )
        : false,
  });

  const workoutRec = selectWorkoutRecommendation(input.recoveryBand, input.soreness, rules, input);
  const cardioRec = selectCardioRecommendation(rules, input);
  const recoveryRec = selectRecoveryRecommendation(input.recoveryBand, input.sleepHours, rules, input);

  return {
    targets: {
      caloriesKcal: calories,
      proteinG,
      dayType: input.dayType,
      calorieRangeMin: calories - 100,
      calorieRangeMax: calories + 100,
    },
    nutrition,
    rules,
    workoutRecommendation: workoutRec,
    cardioRecommendation: cardioRec,
    recoveryRecommendation: recoveryRec,
    activityVerdict: rules.decision,
    calorieAdjustmentReason: reason,
  };
}

function selectWorkoutRecommendation(
  recovery: RecoveryBand,
  soreness: Record<string, number>,
  rules: RuleResult,
  input: RecommendationInput
): string {
  const legSore = Math.max(soreness.quads ?? 0, soreness.hamstrings ?? 0, soreness.glutes ?? 0);

  if (rules.decision === 'rest_only') return 'Rest only. Illness or acute pain.';
  if (input.whoopRecoveryPct != null && input.whoopRecoveryPct < 34) {
    return `WHOOP recovery ${Math.round(input.whoopRecoveryPct)}%. Rest, walk, or mobility only.`;
  }
  if (input.whoopStrainToday != null && input.whoopStrainToday >= 17) {
    return `High strain today (${input.whoopStrainToday.toFixed(1)}). Keep lifting light or skip.`;
  }
  if (recovery === 'poor') return 'Rest, walk, or mobility only';
  if (legSore >= 7) return 'Upper body or light technique work. High leg DOMS.';
  if (recovery === 'moderate' && legSore >= 5) return 'Upper body preferred; cap intensity RPE 7';
  if (rules.softCaps.includes('session_rpe_lte_7')) return 'Proceed with planned workout but cap RPE at 7';
  if (input.whoopRecoveryPct != null && input.whoopRecoveryPct >= 67) {
    return 'Proceed with planned workout';
  }
  const dayLabels: Record<string, string> = {
    leg: 'leg training',
    upper: 'upper-body training',
    sport: input.activity ? input.activity.replace(/_/g, ' ') : 'sport session',
    rest: 'light movement only',
  };
  return `Proceed with ${dayLabels[input.dayType] ?? input.dayType.replace(/_/g, ' ')}`;
}

function selectCardioRecommendation(rules: RuleResult, input: RecommendationInput): string {
  const cardio = input.cardio;
  const activity = input.activity?.toLowerCase() ?? '';

  if (rules.decision === 'blocked') return `Avoid ${activity || 'requested activity'} today`;
  if (rules.decision === 'rest_only') return 'No cardio today. Rest day.';
  if (rules.softCaps.includes('duration_30_min')) return 'Light cardio/sport max 30 min at 60–70% effort';
  if (rules.hardBlocks.includes('running')) return 'Walking or cycling only. No running.';

  if (cardio?.connected) {
    const bothWearables = Boolean(input.whoopConnected && input.stravaConnected);
    const whoopHasLoad =
      bothWearables &&
      whoopCapturedRecentHardLoad(
        input.whoopWeek ?? [],
        input.date.toISOString().split('T')[0]
      );

    if (cardio.todaySessions.length > 0) {
      const done = cardio.todaySessions.map(formatCardioSummary).join('; ');
      if (whoopHasLoad && (input.whoopStrainToday ?? 0) >= 10) {
        return `Strava logged ${done}. WHOOP strain ${input.whoopStrainToday!.toFixed(1)} already reflects today's load. Easy only if you add more.`;
      }
      return `Already logged today: ${done}. Add only easy recovery if needed.`;
    }

    if (
      !whoopHasLoad &&
      cardio.hoursSinceLastHardCardio != null &&
      cardio.hoursSinceLastHardCardio < 24 &&
      cardio.lastHardSession
    ) {
      return `Hard ${cardio.lastHardSession.sport} ${Math.round(cardio.hoursSinceLastHardCardio)}h ago (${formatCardioSummary(cardio.lastHardSession)}). Easy Z2 only, max 30 min.`;
    }

    if (whoopHasLoad && (input.whoopStrainToday ?? 0) >= 14) {
      return `WHOOP strain ${input.whoopStrainToday!.toFixed(1)} captures recent load. Keep cardio easy (Z2, ≤30 min) or rest.`;
    }

    if (
      cardio.weeklyMinutes >= 240 &&
      (input.recoveryBand === 'poor' || (input.whoopRecoveryPct != null && input.whoopRecoveryPct < 50))
    ) {
      const overlapNote =
        cardio.overlapMinutesWithWhoop && cardio.overlapMinutesWithWhoop > 0
          ? ` (${cardio.overlapMinutesWithWhoop} min also in WHOOP strain)`
          : '';
      return `High weekly cardio (${cardio.weeklyMinutes} min${overlapNote}) with low recovery. Walk, mobility, or rest.`;
    }

    if (
      !whoopHasLoad &&
      cardio.yesterdaySessions.some(isHardCardioSession) &&
      (input.soreness.quads ?? 0) >= 5
    ) {
      const y = cardio.yesterdaySessions.find(isHardCardioSession)!;
      return `Legs loaded from yesterday's ${y.sport}. Prefer cycling, swim, or easy walk today.`;
    }

    if (input.recoveryBand === 'good' && cardio.weeklyDistanceKm.run < 20) {
      return `Recovery looks good. Room for a moderate run (45–60 min Z2). ${cardio.weeklyDistanceKm.run} km run volume this week.`;
    }

    if (cardio.lastSession) {
      const ago = cardio.hoursSinceLastSession != null ? `${Math.round(cardio.hoursSinceLastSession)}h ago` : 'recently';
      return `Last cardio ${ago}: ${formatCardioSummary(cardio.lastSession)}. ${cardio.weeklyMinutes} min this week (${cardio.weeklyDistanceKm.run} km run / ${cardio.weeklyDistanceKm.ride} km ride).`;
    }

    return 'No Strava cardio this week. Good window for a moderate session if recovery allows.';
  }

  return 'Cardio OK within calorie and recovery limits';
}

function selectRecoveryRecommendation(
  recovery: RecoveryBand,
  sleep: number | null,
  rules: RuleResult,
  input: RecommendationInput
): string {
  if (input.whoopRecoveryPct != null && input.whoopRecoveryPct < 34) {
    return `WHOOP red (${Math.round(input.whoopRecoveryPct)}%). Prioritize sleep and easy movement.`;
  }
  if (input.whoopSleepScore != null && input.whoopSleepScore < 70) {
    return `Sleep performance ${Math.round(input.whoopSleepScore)}%. Aim for an earlier bedtime tonight.`;
  }
  if (recovery === 'poor') return 'Prioritize sleep tonight; consider extra rest day';
  if (sleep != null && sleep < 6) return 'Sleep debt detected. Aim for 7.5+ hours tonight.';
  if (input.hrvMs != null && input.hrvVsBaselinePct != null && input.hrvVsBaselinePct < -15) {
    return `HRV ${Math.round(input.hrvMs)}ms (${input.hrvVsBaselinePct}% vs baseline). Keep stress low today.`;
  }
  if (rules.warnings.length > 0) return rules.warnings[0];
  if (input.whoopRecoveryPct != null && input.whoopRecoveryPct >= 67) {
    return `WHOOP recovery ${Math.round(input.whoopRecoveryPct)}%. Ready for moderate training.`;
  }
  return 'Recovery adequate for moderate training';
}

export function shouldRunWalkOrRest(rules: RuleResult): 'rest' | 'walk' | 'train' {
  if (rules.decision === 'rest_only') return 'rest';
  if (rules.decision === 'blocked') return 'walk';
  if (rules.softCaps.length > 0) return 'walk';
  return 'train';
}
