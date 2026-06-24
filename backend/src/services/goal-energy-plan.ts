import { hyphenToUnderscore } from '@ai-fitness-os/shared';
export const KCAL_PER_KG = 7700;

export type GoalEnergyDirection = 'lose' | 'gain';

export interface GoalEnergyPlanInput {
  today: string;
  phase: string | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  targetDate: string | null;
  caloriesTarget: number;
  caloriesEaten: number;
  whoopBurnKcal: number | null;
}

export interface GoalEnergyPlan {
  direction: GoalEnergyDirection;
  targetWeightKg: number;
  currentWeightKg: number;
  targetDate: string | null;
  daysRemaining: number | null;
  kgRemaining: number;
  requiredWeeklyKg: number;
  /** Positive = daily deficit (burn − eat). Negative = daily surplus (eat − burn). */
  requiredEnergyDeltaKcal: number;
  burnTargetKcal: number;
  maxEatKcal: number | null;
  /** WHOOP burn is below static pace reference — UI should emphasize today's cap, not burn target. */
  lowBurnDay: boolean;
  /** kcal over maxEatKcal when behind pace on a fat-loss day (equals gap vs cap when applicable). */
  budgetOverKcal: number | null;
  actualEnergyDeltaKcal: number | null;
  gapKcal: number | null;
  onTrack: boolean;
  paceLabel: string;
  detail: string;
}

const MIN_DAYS = 7;
const MAX_WEEKLY_LOSS_KG = 1;
const MAX_WEEKLY_GAIN_KG = 0.5;
const DEFAULT_WEEKLY_LOSS_KG = 0.5;
const DEFAULT_WEEKLY_GAIN_KG = 0.25;
const ON_TRACK_TOLERANCE_KCAL = 80;

function daysBetween(startIso: string, endIso: string): number {
  const ms =
    new Date(`${endIso.slice(0, 10)}T12:00:00`).getTime() -
    new Date(`${startIso.slice(0, 10)}T12:00:00`).getTime();
  return Math.max(MIN_DAYS, Math.round(ms / 86_400_000));
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function formatShortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function weeklyKcalFromKg(weeklyKg: number): number {
  return Math.round((weeklyKg * KCAL_PER_KG) / 7);
}

export function computeGoalEnergyPlan(input: GoalEnergyPlanInput): GoalEnergyPlan | null {
  const current = input.currentWeightKg;
  const target = input.targetWeightKg;
  if (current == null || target == null) return null;

  const kgGap = current - target;
  if (Math.abs(kgGap) < 0.15) return null;

  const direction: GoalEnergyDirection = kgGap > 0 ? 'lose' : 'gain';
  const kgRemaining = Math.round(Math.abs(kgGap) * 10) / 10;

  const phase = hyphenToUnderscore(input.phase ?? '');
  if (phase === 'maintain' && kgRemaining < 1) return null;

  let daysRemaining: number | null = null;
  let requiredWeeklyKg: number;

  if (input.targetDate && input.targetDate > input.today) {
    daysRemaining = daysBetween(input.today, input.targetDate);
    const weeks = daysRemaining / 7;
    requiredWeeklyKg = kgRemaining / weeks;
    if (direction === 'lose') {
      requiredWeeklyKg = clamp(requiredWeeklyKg, 0.15, MAX_WEEKLY_LOSS_KG);
    } else {
      requiredWeeklyKg = clamp(requiredWeeklyKg, 0.1, MAX_WEEKLY_GAIN_KG);
    }
  } else {
    requiredWeeklyKg = direction === 'lose' ? DEFAULT_WEEKLY_LOSS_KG : DEFAULT_WEEKLY_GAIN_KG;
  }

  requiredWeeklyKg = Math.round(requiredWeeklyKg * 100) / 100;

  let requiredEnergyDeltaKcal = weeklyKcalFromKg(requiredWeeklyKg);
  if (direction === 'lose') {
    requiredEnergyDeltaKcal = clamp(requiredEnergyDeltaKcal, 200, 900);
  } else {
    requiredEnergyDeltaKcal = -clamp(weeklyKcalFromKg(requiredWeeklyKg), 150, 650);
  }

  const burnTargetKcal = Math.round(input.caloriesTarget + requiredEnergyDeltaKcal);
  const actualEnergyDeltaKcal =
    input.whoopBurnKcal != null
      ? Math.round(input.whoopBurnKcal - input.caloriesEaten)
      : null;

  let gapKcal: number | null = null;
  let onTrack = false;
  if (actualEnergyDeltaKcal != null) {
    if (direction === 'lose') {
      gapKcal = requiredEnergyDeltaKcal - actualEnergyDeltaKcal;
      onTrack = gapKcal <= ON_TRACK_TOLERANCE_KCAL;
    } else {
      gapKcal = actualEnergyDeltaKcal - requiredEnergyDeltaKcal;
      onTrack = gapKcal <= ON_TRACK_TOLERANCE_KCAL;
    }
  }

  const maxEatKcal =
    input.whoopBurnKcal != null
      ? Math.round(input.whoopBurnKcal - requiredEnergyDeltaKcal)
      : null;

  const lowBurnDay =
    input.whoopBurnKcal != null && burnTargetKcal > input.whoopBurnKcal + 120;

  const budgetOverKcal =
    direction === 'lose' &&
    maxEatKcal != null &&
    input.caloriesEaten > maxEatKcal
      ? Math.round(input.caloriesEaten - maxEatKcal)
      : null;

  const paceLabel =
    direction === 'lose'
      ? `${requiredWeeklyKg} kg/wk loss`
      : `${requiredWeeklyKg} kg/wk gain`;

  const dateBit =
    input.targetDate && daysRemaining != null
      ? `by ${formatShortDate(input.targetDate)} (${daysRemaining}d)`
      : 'at a steady pace';

  let detail: string;
  if (direction === 'lose') {
    if (actualEnergyDeltaKcal == null) {
      detail = `Goal: ${kgRemaining} kg to lose ${dateBit}. Aim for ~${requiredEnergyDeltaKcal} kcal/day deficit.`;
    } else if (onTrack) {
      detail =
        maxEatKcal != null && input.whoopBurnKcal != null
          ? `Within today's fat-loss cap (~${maxEatKcal} kcal on ${input.whoopBurnKcal} WHOOP burn) — on pace for ${target} kg ${dateBit}.`
          : `On pace for ${target} kg ${dateBit} — ~${requiredEnergyDeltaKcal} kcal/day deficit needed.`;
    } else if (budgetOverKcal != null && maxEatKcal != null && input.whoopBurnKcal != null) {
      detail = `${budgetOverKcal} kcal over today's fat-loss cap (max ~${maxEatKcal} on ${input.whoopBurnKcal} WHOOP burn) for ${target} kg ${dateBit}.`;
    } else if (gapKcal != null && gapKcal > 0) {
      detail = `${gapKcal} kcal behind the ~${requiredEnergyDeltaKcal} kcal/day deficit pace for ${target} kg ${dateBit}.`;
    } else {
      detail = `Ahead of the ${requiredEnergyDeltaKcal} kcal/day deficit pace for ${target} kg ${dateBit}.`;
    }
  } else if (actualEnergyDeltaKcal == null) {
    detail = `Goal: ${kgRemaining} kg to gain ${dateBit}. Aim for ~${Math.abs(requiredEnergyDeltaKcal)} kcal/day surplus.`;
  } else if (onTrack) {
    detail = `On pace for ${target} kg ${dateBit} — ~${Math.abs(requiredEnergyDeltaKcal)} kcal/day surplus needed.`;
  } else if (gapKcal != null && gapKcal > 0) {
    detail = `${gapKcal} kcal short of the ~${Math.abs(requiredEnergyDeltaKcal)} kcal/day surplus to hit ${target} kg ${dateBit}.`;
  } else {
    detail = `Ahead of surplus pace for ${target} kg ${dateBit}.`;
  }

  return {
    direction,
    targetWeightKg: target,
    currentWeightKg: current,
    targetDate: input.targetDate,
    daysRemaining,
    kgRemaining,
    requiredWeeklyKg,
    requiredEnergyDeltaKcal,
    burnTargetKcal,
    maxEatKcal,
    lowBurnDay,
    budgetOverKcal,
    actualEnergyDeltaKcal,
    gapKcal,
    onTrack,
    paceLabel,
    detail,
  };
}
