import type { DayType, PlannedTargets, RecoveryBand, RuleResult, CardioSnapshot } from '@ai-fitness-os/shared';
import { evaluateRules, evaluateNutritionHints, formatHardStops, type RulesInput } from './rules-engine';
import { applyTargets, sumMealMacros, weightTrendKgPerWeek } from './calculations';
import { strainCalorieAdjustment } from './wearable-coaching';
import { formatCardioSummary, isRunSport } from './cardio-context';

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
  whoopWeek?: import('@ai-fitness-os/shared').WearableDailyMetrics[];
}

/** push = go train · cap = train smart · recover = back off today */
export type Readiness = 'push' | 'cap' | 'recover';

export interface DailyRecommendation {
  targets: PlannedTargets;
  nutrition: ReturnType<typeof applyTargets>;
  rules: RuleResult;
  /** One line the coach leads with. */
  todayCoaching: string;
  hardStops: string[];
  readiness: Readiness;
  /** @deprecated use todayCoaching — kept for UI/tests */
  workoutRecommendation: string;
  cardioRecommendation: string;
  recoveryRecommendation: string;
  activityVerdict: RuleResult['decision'];
  trainingPosture: Readiness;
  calorieAdjustmentReason?: string;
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

  const rulesInput = buildRulesInput(input, nutrition, weightTrend, weeklyAvg);
  const rules = evaluateRules(rulesInput);
  const hardStops = formatHardStops(rules);
  const readiness = resolveReadiness(input, rules);
  const todayCoaching = buildTodayCoaching(input, rules, readiness);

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
    todayCoaching,
    hardStops,
    readiness,
    workoutRecommendation: todayCoaching,
    cardioRecommendation: todayCoaching,
    recoveryRecommendation: todayCoaching,
    activityVerdict: rules.decision,
    trainingPosture: readiness,
    calorieAdjustmentReason: reason,
  };
}

function buildRulesInput(
  input: RecommendationInput,
  nutrition: ReturnType<typeof applyTargets>,
  weightTrend: number | null,
  weeklyAvg: number | null
): RulesInput {
  return {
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
    fatEaten: sumMealMacros(input.meals).fatEaten,
    fatTarget: input.fatTarget ?? Math.round((input.baseCalories * 0.25) / 9),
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
    whoopCapturedRecentHardLoad: false,
  };
}

export function resolveReadiness(input: RecommendationInput, rules: RuleResult): Readiness {
  if (rules.decision === 'rest_only' || input.illnessFlag) return 'recover';

  const whoop = input.whoopRecoveryPct ?? null;
  if (whoop != null && whoop < 34) return 'recover';
  if (input.whoopStrainToday != null && input.whoopStrainToday >= 17) return 'recover';

  const legSore = Math.max(input.soreness.quads ?? 0, input.soreness.hamstrings ?? 0);
  if (legSore >= 7) return 'cap';
  if (whoop != null && whoop < 67) return 'cap';
  if (input.recoveryBand === 'moderate' || input.recoveryBand === 'poor') return 'cap';
  if (input.dayType === 'rest') return 'cap';

  return 'push';
}

function buildTodayCoaching(input: RecommendationInput, rules: RuleResult, readiness: Readiness): string {
  const whoop = input.whoopRecoveryPct;
  const whoopLine = whoop != null ? `WHOOP ${Math.round(whoop)}%. ` : '';
  const day = dayLabel(input.dayType);

  if (readiness === 'recover') {
    if (rules.decision === 'rest_only') {
      return `${whoopLine}Recover hard today — illness or pain. Walk, sleep, come back ready to push.`;
    }
    return `${whoopLine}Body needs recovery. Easy Z2, mobility, or full rest — save the aggression for tomorrow.`;
  }

  if (readiness === 'cap') {
    if (input.dayType === 'rest') {
      return `${whoopLine}Planned active recovery — move blood (Z2 bike, swim, walk). No heavy lifts; stay loose.`;
    }
    if (whoop != null && whoop < 67) {
      return `${whoopLine}Train ${day}, but cap RPE ~7–8. Push quality reps, not ego volume.`;
    }
    const legSore = Math.max(input.soreness.quads ?? 0, input.soreness.hamstrings ?? 0);
    if (legSore >= 7) {
      return `${whoopLine}Legs are cooked — pivot to upper or technique. Don't force heavy leg work.`;
    }
    return `${whoopLine}Train ${day} with intent, but respect soreness and sleep. Push where it counts.`;
  }

  // push
  const strainNote =
    input.whoopStrainToday != null && input.whoopStrainToday >= 14
      ? ` Strain ${input.whoopStrainToday.toFixed(1)} already on the board — earn the session, don't junk volume.`
      : '';
  const cardio = input.cardio;
  const cardioNote =
    cardio?.connected && cardio.todaySessions.length === 0 && whoop != null && whoop >= 67
      ? ' Room for conditioning if you want it.'
      : cardio?.connected && cardio.todaySessions.length > 0
        ? ` Cardio logged: ${cardio.todaySessions.map(formatCardioSummary).join('; ')}.`
        : '';

  return `${whoopLine}Green light — hit ${day}. Train with aggression, fuel it, sleep like an athlete.${strainNote}${cardioNote}`;
}

function dayLabel(dayType: DayType): string {
  const labels: Record<string, string> = {
    leg: 'legs',
    upper: 'upper',
    sport: 'sport',
    rest: 'active recovery',
  };
  return labels[dayType] ?? dayType;
}

export function determineDayType(
  plannedWorkout: string | null,
  completedWorkoutMuscles: string[]
): DayType {
  const legMuscles = ['quads', 'hamstrings', 'glutes', 'calves'];
  if (completedWorkoutMuscles.some((m) => legMuscles.includes(m))) return 'leg';
  if (plannedWorkout?.includes('leg')) return 'leg';
  if (plannedWorkout?.includes('sport') || plannedWorkout?.includes('pickleball')) return 'sport';
  if (plannedWorkout === 'rest') return 'rest';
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
  }

  const strainBump = strainCalorieAdjustment(strainToday ?? null, recoveryPct ?? null);
  if (strainBump > 0) {
    calories += strainBump;
    reasons.push(`WHOOP strain +${strainBump} kcal`);
  }

  if (weightTrend != null) {
    if (weightTrend < -0.4) {
      calories += 100;
      reasons.push('Weight trending down, +100 kcal');
    } else if (weightTrend > 0.3) {
      calories -= 100;
      reasons.push('Weight trending up, -100 kcal');
    }
  }

  return { calories, reason: reasons.length ? reasons.join('; ') : undefined };
}

export function shouldRunWalkOrRest(rules: RuleResult, readiness?: Readiness): 'rest' | 'walk' | 'train' {
  if (readiness === 'recover' || rules.decision === 'rest_only') return 'rest';
  if (readiness === 'cap' || rules.decision === 'blocked') return 'walk';
  return 'train';
}

// Legacy alias
export type TrainingPosture = Readiness;
export const resolveTrainingPosture = resolveReadiness;
