import type { DayType, PlannedTargets, RecoveryBand, CardioSnapshot } from '@ai-fitness-os/shared';
import { applyTargets, sumMealMacros, weightTrendKgPerWeek } from './calculations';
import { strainCalorieAdjustment } from './wearable-coaching';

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

/** UI badge only — LLM judges training from snapshot facts. */
export type Readiness = 'push' | 'cap' | 'recover';

export interface AthleteSignals {
  readiness: Readiness;
  illnessFlag: boolean;
  whoopRecoveryPct: number | null;
  whoopStrainToday: number | null;
  weeklyHardSessions: number;
  proteinRemaining: number;
  caloriesRemaining: number;
  proteinBehindPace: boolean;
  legSorenessHigh: boolean;
  activeInjuryCount: number;
}

export interface DailyRecommendation {
  targets: PlannedTargets;
  nutrition: ReturnType<typeof applyTargets>;
  signals: AthleteSignals;
  readiness: Readiness;
  calorieAdjustmentReason?: string;
  /** @deprecated use signals — kept for API compat */
  todayCoaching: string;
  workoutRecommendation: string;
  cardioRecommendation: string;
  recoveryRecommendation: string;
  trainingPosture: Readiness;
}

export function effectiveTrainingDay(input: RecommendationInput): DayType {
  if (input.dayType !== 'rest') return input.dayType;
  if (input.illnessFlag) return 'rest';
  const whoop = input.whoopRecoveryPct ?? null;
  if (whoop != null && whoop >= 67) return 'upper';
  return 'rest';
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
  const nutrition = applyTargets(sumMealMacros(input.meals), calories, proteinG);
  const signals = buildSignals(input, nutrition);
  const readinessLine = formatReadinessLine(signals);

  return {
    targets: {
      caloriesKcal: calories,
      proteinG,
      dayType: input.dayType,
      calorieRangeMin: calories - 100,
      calorieRangeMax: calories + 100,
    },
    nutrition,
    signals,
    readiness: signals.readiness,
    calorieAdjustmentReason: reason,
    todayCoaching: readinessLine,
    workoutRecommendation: readinessLine,
    cardioRecommendation: readinessLine,
    recoveryRecommendation: readinessLine,
    trainingPosture: signals.readiness,
  };
}

export function resolveReadiness(input: RecommendationInput): Readiness {
  const trainingDay = effectiveTrainingDay(input);
  const dayInput = trainingDay === input.dayType ? input : { ...input, dayType: trainingDay };
  return computeReadiness(dayInput);
}

function buildSignals(
  input: RecommendationInput,
  nutrition: ReturnType<typeof applyTargets>
): AthleteSignals {
  const trainingDay = effectiveTrainingDay(input);
  const dayInput = trainingDay === input.dayType ? input : { ...input, dayType: trainingDay };
  const readiness = computeReadiness(dayInput);
  const legSore = Math.max(input.soreness.quads ?? 0, input.soreness.hamstrings ?? 0);
  const hour = input.date.getHours();
  const proteinPace = nutrition.proteinTarget > 0 ? nutrition.proteinEaten / nutrition.proteinTarget : 1;
  const expectedPace = Math.min(1, hour >= 18 ? 0.75 : hour >= 14 ? 0.55 : hour >= 10 ? 0.35 : 0.15);

  return {
    readiness,
    illnessFlag: input.illnessFlag,
    whoopRecoveryPct: input.whoopRecoveryPct ?? null,
    whoopStrainToday: input.whoopStrainToday ?? null,
    weeklyHardSessions: input.weeklyHardSessions,
    proteinRemaining: nutrition.proteinRemaining,
    caloriesRemaining: nutrition.caloriesRemaining,
    proteinBehindPace: hour >= 14 && proteinPace < expectedPace && nutrition.proteinRemaining > 40,
    legSorenessHigh: legSore >= 7,
    activeInjuryCount: input.injuries.filter((i) => i.status === 'active').length,
  };
}

function computeReadiness(input: RecommendationInput): Readiness {
  if (input.illnessFlag) return 'recover';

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

function formatReadinessLine(signals: AthleteSignals): string {
  const whoop =
    signals.whoopRecoveryPct != null ? `WHOOP ${Math.round(signals.whoopRecoveryPct)}%` : 'WHOOP n/a';
  return `Readiness: ${signals.readiness} · ${whoop} · ${signals.caloriesRemaining} kcal left · ${signals.proteinRemaining}g protein left`;
}

export function formatSignalsForLlm(signals: AthleteSignals, dayType: DayType): string {
  const flags: string[] = [
    `readiness: ${signals.readiness}`,
    `schedule: ${dayType}`,
    signals.illnessFlag ? 'illness_flagged' : null,
    signals.legSorenessHigh ? 'leg_soreness_high' : null,
    signals.proteinBehindPace ? 'protein_behind_pace' : null,
    signals.activeInjuryCount > 0 ? `active_injuries: ${signals.activeInjuryCount}` : null,
    signals.weeklyHardSessions > 0 ? `hard_days_7d: ${signals.weeklyHardSessions}` : null,
  ].filter(Boolean) as string[];

  return flags.join(' · ');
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

export function shouldRunWalkOrRest(readiness: Readiness): 'rest' | 'walk' | 'train' {
  if (readiness === 'recover') return 'rest';
  if (readiness === 'cap') return 'walk';
  return 'train';
}

export type TrainingPosture = Readiness;
export const resolveTrainingPosture = resolveReadiness;