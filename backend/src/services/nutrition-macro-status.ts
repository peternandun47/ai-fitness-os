import type { NutritionMeal } from './nutrition';

export type MacroStatus = 'win' | 'caution' | 'behind' | 'over';

export interface MacroProgress {
  key: string;
  label: string;
  eaten: number;
  target: number;
  remaining: number;
  unit: string;
  pctOfTarget: number;
  status: MacroStatus;
  statusLabel: string;
  goal: 'minimize' | 'maximize';
}

export interface NutritionDayScore {
  status: MacroStatus;
  label: string;
  summary: string;
}

const HIGH_FIBER_KEYWORDS = [
  'dal', 'rajma', 'chana', 'bean', 'lentil', 'sabzi', 'palak', 'bhindi', 'gobi',
  'beans', 'salad', 'fruit', 'apple', 'banana', 'oats', 'vegetable', 'spinach',
] as const;
const MED_FIBER_KEYWORDS = ['rice', 'idli', 'dosa', 'roti', 'chapati', 'naan', 'bread', 'paratha'] as const;

function fiberFactorForName(name: string): number {
  const n = name.toLowerCase();
  if (HIGH_FIBER_KEYWORDS.some((k) => n.includes(k))) return 0.22;
  if (MED_FIBER_KEYWORDS.some((k) => n.includes(k))) return 0.1;
  return 0.14;
}

/** Estimate fiber (g) from item rows (history / batch paths). */
export function estimateFiberGFromItemRows(
  items: { displayName: string; carbs: number }[],
  mealOnlyCarbs: { carbs: number }[] = []
): number {
  let total = 0;
  for (const item of items) {
    total += item.carbs * fiberFactorForName(item.displayName);
  }
  for (const meal of mealOnlyCarbs) {
    if (meal.carbs > 0) total += meal.carbs * 0.12;
  }
  return Math.round(total * 10) / 10;
}

/** Estimate fiber (g) from parsed meal items when fiber is not stored in DB. */
/** Sum stored fiber when logged; otherwise estimate from food names. */
export function computeFiberEaten(
  meals: Array<{ fiber?: number | null; items: { displayName: string; carbs: number }[]; carbs: number }>
): number {
  const stored = meals
    .map((m) => m.fiber)
    .filter((f): f is number => f != null && f >= 0);

  if (stored.length === meals.length && meals.length > 0) {
    return Math.round(stored.reduce((sum, f) => sum + f, 0) * 10) / 10;
  }

  if (stored.length > 0) {
    const estimatedMeals = meals.filter((m) => m.fiber == null);
    const storedSum = stored.reduce((sum, f) => sum + f, 0);
    return Math.round((storedSum + estimateFiberG(estimatedMeals as NutritionMeal[])) * 10) / 10;
  }

  return estimateFiberG(meals as NutritionMeal[]);
}

export function estimateFiberG(meals: NutritionMeal[]): number {
  let total = 0;
  for (const meal of meals) {
    for (const item of meal.items) {
      total += item.carbs * fiberFactorForName(item.displayName);
    }
    if (!meal.items.length && meal.carbs > 0) {
      total += meal.carbs * 0.12;
    }
  }
  return Math.round(total * 10) / 10;
}

export function macroTargetsFromCalories(caloriesKcal: number, proteinG: number): {
  fatG: number;
  carbsG: number;
  fiberG: number;
} {
  const fatG = Math.round((caloriesKcal * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((caloriesKcal - proteinG * 4 - fatG * 9) / 4));
  const fiberG = Math.max(25, Math.round((caloriesKcal / 1000) * 14));
  return { fatG, carbsG, fiberG };
}

/** Expected share of daily target consumed by this hour (even-ish meal spread). */
export function expectedProgressPct(hour: number): number {
  if (hour < 7) return 0.08;
  if (hour < 10) return 0.22;
  if (hour < 13) return 0.45;
  if (hour < 16) return 0.58;
  if (hour < 19) return 0.78;
  if (hour < 21) return 0.9;
  return 1;
}

function statusLabel(status: MacroStatus): string {
  switch (status) {
    case 'win':
      return 'On track';
    case 'caution':
      return 'Watch';
    case 'behind':
      return 'Behind';
    case 'over':
      return 'Over';
  }
}

function evaluateMacro(
  key: string,
  label: string,
  eaten: number,
  target: number,
  unit: string,
  goal: 'minimize' | 'maximize',
  isToday: boolean,
  hour: number
): MacroProgress {
  const pctOfTarget = target > 0 ? Math.round((eaten / target) * 100) : 0;
  const remaining =
    goal === 'maximize'
      ? Math.max(0, Math.round((target - eaten) * 10) / 10)
      : Math.max(0, Math.round((target - eaten) * 10) / 10);

  let status: MacroStatus = 'caution';

  if (isToday) {
    const expected = expectedProgressPct(hour) * target;
    const ratio = target > 0 ? eaten / target : 0;
    const pace = expectedProgressPct(hour);

    if (goal === 'maximize') {
      if (ratio >= 1) status = 'win';
      else if (ratio >= pace - 0.12) status = 'win';
      else if (ratio >= pace - 0.28) status = 'caution';
      else status = 'behind';
    } else {
      if (eaten > target) status = 'over';
      else if (ratio <= pace + 0.08) status = 'win';
      else if (ratio <= pace + 0.2) status = 'caution';
      else status = 'over';
    }
  } else {
    if (goal === 'maximize') {
      if (pctOfTarget >= 90) status = 'win';
      else if (pctOfTarget >= 70) status = 'caution';
      else status = 'behind';
    } else {
      if (pctOfTarget <= 100) status = 'win';
      else if (pctOfTarget <= 115) status = 'caution';
      else status = 'over';
    }
  }

  return {
    key,
    label,
    eaten,
    target,
    remaining,
    unit,
    pctOfTarget,
    status,
    statusLabel: statusLabel(status),
    goal,
  };
}

export function buildMacroProgress(input: {
  caloriesEaten: number;
  caloriesTarget: number;
  proteinEaten: number;
  proteinTarget: number;
  fatEaten: number;
  carbsEaten: number;
  fiberEaten: number;
  fatTarget: number;
  carbsTarget: number;
  fiberTarget: number;
  isToday: boolean;
  hour: number;
}): MacroProgress[] {
  return [
    evaluateMacro('calories', 'Calories', input.caloriesEaten, input.caloriesTarget, 'kcal', 'minimize', input.isToday, input.hour),
    evaluateMacro('protein', 'Protein', input.proteinEaten, input.proteinTarget, 'g', 'maximize', input.isToday, input.hour),
    evaluateMacro('fat', 'Fat', input.fatEaten, input.fatTarget, 'g', 'minimize', input.isToday, input.hour),
    evaluateMacro('carbs', 'Carbs', input.carbsEaten, input.carbsTarget, 'g', 'minimize', input.isToday, input.hour),
    evaluateMacro('fiber', 'Fiber', input.fiberEaten, input.fiberTarget, 'g', 'maximize', input.isToday, input.hour),
  ];
}

export function buildNutritionDayScore(macros: MacroProgress[], isToday: boolean): NutritionDayScore {
  const wins = macros.filter((m) => m.status === 'win').length;
  const overs = macros.filter((m) => m.status === 'over').length;
  const behind = macros.filter((m) => m.status === 'behind').length;

  if (overs >= 2) {
    return {
      status: 'over',
      label: isToday ? 'Over budget' : 'Over targets',
      summary: 'Fat, carbs, or calories ran high today.',
    };
  }
  if (behind >= 2 && isToday) {
    return {
      status: 'behind',
      label: 'Behind pace',
      summary: 'Protein or fiber is lagging for this time of day.',
    };
  }
  if (wins >= 4) {
    return {
      status: 'win',
      label: isToday ? 'Winning today' : 'Strong day',
      summary: 'Macros are on track across the board.',
    };
  }
  if (wins >= 2 && overs === 0) {
    return {
      status: 'win',
      label: isToday ? 'Mostly on track' : 'Solid day',
      summary: 'Most macros look good. Keep going.',
    };
  }
  return {
    status: 'caution',
    label: isToday ? 'Mixed' : 'Mixed',
    summary: 'A few macros need attention before the day ends.',
  };
}
