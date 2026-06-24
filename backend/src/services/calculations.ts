import type { DailyNutritionStatus, MacroRange } from '@ai-fitness-os/shared';

export function mifflinStJeorTdee(
  sex: 'male' | 'female' | 'other',
  weightKg: number,
  heightCm: number,
  ageYears: number,
  activityFactor = 1.55
): number {
  const base =
    sex === 'female'
      ? 10 * weightKg + 6.25 * heightCm - 5 * ageYears - 161
      : 10 * weightKg + 6.25 * heightCm - 5 * ageYears + 5;
  return Math.round(base * activityFactor);
}

export function proteinTarget(weightKg: number, phase: string): number {
  const factor = phase === 'cut' ? 2.0 : phase === 'lean_bulk' ? 1.8 : 1.9;
  return Math.round(Math.max(weightKg * factor, weightKg * 1.6));
}

export function sevenDayAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

export function weightTrendKgPerWeek(weights: { date: Date; kg: number }[]): number | null {
  if (weights.length < 2) return null;
  const sorted = [...weights].sort((a, b) => a.date.getTime() - b.date.getTime());
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const days = (last.date.getTime() - first.date.getTime()) / (1000 * 60 * 60 * 24);
  if (days < 1) return null;
  return Math.round(((last.kg - first.kg) / days) * 7 * 100) / 100;
}

export function sumMealMacros(meals: Array<{
  calories_best: number;
  protein_best: number;
  fat_best?: number;
  carbs_best?: number;
}>): DailyNutritionStatus & { fatEaten: number; carbsEaten: number } {
  const eaten = meals.reduce(
    (acc, m) => ({
      calories: acc.calories + Number(m.calories_best || 0),
      protein: acc.protein + Number(m.protein_best || 0),
      fat: acc.fat + Number(m.fat_best || 0),
      carbs: acc.carbs + Number(m.carbs_best || 0),
    }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );

  return {
    caloriesEaten: Math.round(eaten.calories),
    caloriesTarget: 0,
    caloriesRemaining: 0,
    proteinEaten: Math.round(eaten.protein * 10) / 10,
    proteinTarget: 0,
    proteinRemaining: 0,
    fatEaten: Math.round(eaten.fat * 10) / 10,
    carbsEaten: Math.round(eaten.carbs * 10) / 10,
  };
}

export function applyTargets(
  status: ReturnType<typeof sumMealMacros>,
  caloriesTarget: number,
  proteinTargetG: number
): DailyNutritionStatus & { fatEaten: number; carbsEaten: number } {
  return {
    ...status,
    caloriesTarget,
    caloriesRemaining: Math.max(0, Math.round(caloriesTarget - status.caloriesEaten)),
    proteinTarget: proteinTargetG,
    proteinRemaining: Math.max(0, Math.round((proteinTargetG - status.proteinEaten) * 10) / 10),
  };
}

export function computeMacrosForQuantity(
  per100g: { calories: number; protein: number; fat: number; carbs: number },
  quantityG: number
): MacroRange & { protein: number; fat: number; carbs: number } {
  const factor = quantityG / 100;
  const uncertainty = 0.12;
  const best = {
    calories: Math.round(per100g.calories * factor),
    protein: Math.round(per100g.protein * factor * 10) / 10,
    fat: Math.round(per100g.fat * factor * 10) / 10,
    carbs: Math.round(per100g.carbs * factor * 10) / 10,
  };
  return {
    best: best.calories,
    min: Math.round(best.calories * (1 - uncertainty)),
    max: Math.round(best.calories * (1 + uncertainty)),
    protein: best.protein,
    fat: best.fat,
    carbs: best.carbs,
  };
}

export function rawToCookedWeight(rawG: number, yieldFactor: number): number {
  return Math.round(rawG * yieldFactor * 10) / 10;
}

export function workoutVolume(sets: Array<{ reps: number; load_kg: number }>): number {
  return sets.reduce((sum, s) => sum + (s.reps || 0) * (s.load_kg || 0), 0);
}

export function computeFatigueScore(
  exercises: Array<{ muscleGroups: string[]; sets: Array<{ reps: number; rpe?: number }>; fatigueWeight: number }>
): number {
  let score = 0;
  for (const ex of exercises) {
    const setCount = ex.sets.filter((s) => !s.rpe || s.rpe >= 6).length;
    score += setCount * ex.fatigueWeight;
    for (const s of ex.sets) {
      if (s.rpe && s.rpe >= 9) score += 2;
    }
  }
  return Math.min(10, Math.round(score / 3 * 10) / 10);
}

export function muscleVolumeMap(
  exercises: Array<{ muscleGroups: string[]; sets: Array<{ reps: number }> }>
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const ex of exercises) {
    const sets = ex.sets.length;
    for (const mg of ex.muscleGroups) {
      map[mg] = (map[mg] || 0) + sets;
    }
  }
  return map;
}

export function computeRecoveryBand(input: {
  sleepHours: number | null;
  hrvVsBaselinePct: number | null;
  manualEnergy: number | null;
  illnessFlag?: boolean;
}): 'poor' | 'moderate' | 'good' {
  if (input.illnessFlag) return 'poor';
  let score = 0;
  if (input.sleepHours != null) {
    if (input.sleepHours >= 7.5) score += 2;
    else if (input.sleepHours >= 6.5) score += 1;
    else score -= 1;
  }
  if (input.hrvVsBaselinePct != null) {
    if (input.hrvVsBaselinePct >= -5) score += 2;
    else if (input.hrvVsBaselinePct >= -15) score += 0;
    else score -= 2;
  }
  if (input.manualEnergy != null) {
    if (input.manualEnergy >= 7) score += 1;
    else if (input.manualEnergy <= 4) score -= 1;
  }
  if (score >= 3) return 'good';
  if (score >= 0) return 'moderate';
  return 'poor';
}

export function hrvVsBaseline(current: number, baseline: number): number {
  if (baseline === 0) return 0;
  return Math.round(((current - baseline) / baseline) * 1000) / 10;
}

export function weeklyCalorieAverage(dailyCalories: number[]): number | null {
  if (dailyCalories.length === 0) return null;
  return Math.round(dailyCalories.reduce((a, b) => a + b, 0) / dailyCalories.length);
}

export function proteinHitRate(daysHit: number, totalDays: number): number {
  if (totalDays === 0) return 0;
  return Math.round((daysHit / totalDays) * 100);
}

export function estimateLeanMass(weightKg: number, bodyFatPct: number): number {
  return Math.round(weightKg * (1 - bodyFatPct / 100) * 10) / 10;
}

export function targetWeightAtBodyFat(currentWeightKg: number, currentBfPct: number, targetBfPct: number): number {
  const leanMass = estimateLeanMass(currentWeightKg, currentBfPct);
  return Math.round((leanMass / (1 - targetBfPct / 100)) * 10) / 10;
}

export function recompPhaseSignal(input: {
  weightDeltaKg: number | null;
  strengthMaintained: boolean;
  waistDeltaCm: number | null;
  proteinHitRate: number;
}): 'continue_recomp' | 'mini_cut' | 'lean_bulk' | 'fix_protein' | 'plateau' {
  if (input.proteinHitRate < 70) return 'fix_protein';
  if (input.weightDeltaKg != null && input.weightDeltaKg > 0.5 && !input.strengthMaintained) return 'mini_cut';
  if (input.weightDeltaKg != null && input.weightDeltaKg < -0.7) return 'lean_bulk';
  if (input.waistDeltaCm != null && input.waistDeltaCm < -1 && input.weightDeltaKg != null && input.weightDeltaKg >= 0) {
    return 'continue_recomp';
  }
  if (input.weightDeltaKg != null && Math.abs(input.weightDeltaKg) < 0.2) return 'plateau';
  return 'continue_recomp';
}
