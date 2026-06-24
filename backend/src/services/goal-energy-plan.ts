import { hyphenToUnderscore } from '@ai-fitness-os/shared';
export const KCAL_PER_KG = 7700;

export type GoalEnergyDirection = 'lose' | 'gain';

export interface GoalPaceInput {
  today: string;
  phase: string | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  targetDate: string | null;
}

export interface GoalPace {
  direction: GoalEnergyDirection;
  targetWeightKg: number;
  currentWeightKg: number;
  targetDate: string | null;
  daysRemaining: number | null;
  kgRemaining: number;
  requiredWeeklyKg: number;
  /** Positive = daily deficit (burn − eat). Negative = daily surplus (eat − burn). */
  requiredEnergyDeltaKcal: number;
  paceLabel: string;
  dateBit: string;
}

export interface GoalEnergyPlanInput extends GoalPaceInput {
  caloriesTarget: number;
  caloriesEaten: number;
  /** Projected or actual burn for comparing against plan burn (not for lowering eat target). */
  burnKcalForCap: number | null;
  /** Burn so far for comparing today's deficit vs goal pace (WHOOP now, not projected). */
  burnKcalActual: number | null;
}

export interface GoalEnergyPlan extends GoalPace {
  burnTargetKcal: number;
  /** Fat-loss: eat target. Gain: min eat at projected burn to hold surplus pace. */
  maxEatKcal: number | null;
  /** plan burn − projected burn when below plan at planned eat (fat-loss). */
  burnShortfallKcal: number | null;
  /** projected burn − plan burn when above plan (fat-loss). */
  burnSurplusKcal: number | null;
  /** Burn is below static pace reference — UI should emphasize activity, not eating less. */
  lowBurnDay: boolean;
  /** kcal over eat target on a fat-loss day. */
  budgetOverKcal: number | null;
  actualEnergyDeltaKcal: number | null;
  gapKcal: number | null;
  onTrack: boolean;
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

/** Goal-only pace — derived from weight target & timeline, not WHOOP or food logged today. */
export function computeGoalPace(input: GoalPaceInput): GoalPace | null {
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

  const paceLabel =
    direction === 'lose'
      ? `${requiredWeeklyKg} kg/wk loss`
      : `${requiredWeeklyKg} kg/wk gain`;

  const dateBit =
    input.targetDate && daysRemaining != null
      ? `by ${formatShortDate(input.targetDate)} (${daysRemaining}d)`
      : 'at a steady pace';

  return {
    direction,
    targetWeightKg: target,
    currentWeightKg: current,
    targetDate: input.targetDate,
    daysRemaining,
    kgRemaining,
    requiredWeeklyKg,
    requiredEnergyDeltaKcal,
    paceLabel,
    dateBit,
  };
}

export function computeGoalEnergyPlan(input: GoalEnergyPlanInput): GoalEnergyPlan | null {
  const pace = computeGoalPace(input);
  if (!pace) return null;

  const {
    direction,
    targetWeightKg: target,
    requiredEnergyDeltaKcal,
    kgRemaining,
    dateBit,
  } = pace;

  const eatTarget = Math.round(input.caloriesTarget);
  const burnTargetKcal = Math.round(eatTarget + requiredEnergyDeltaKcal);
  const actualEnergyDeltaKcal =
    input.burnKcalActual != null
      ? Math.round(input.burnKcalActual - input.caloriesEaten)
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
    direction === 'lose'
      ? eatTarget
      : input.burnKcalForCap != null
        ? Math.round(input.burnKcalForCap - requiredEnergyDeltaKcal)
        : null;

  const burnShortfallKcal =
    direction === 'lose' &&
    input.burnKcalForCap != null &&
    burnTargetKcal > input.burnKcalForCap + 40
      ? Math.round(burnTargetKcal - input.burnKcalForCap)
      : null;

  const burnSurplusKcal =
    direction === 'lose' &&
    input.burnKcalForCap != null &&
    input.burnKcalForCap > burnTargetKcal + 40
      ? Math.round(input.burnKcalForCap - burnTargetKcal)
      : null;

  const lowBurnDay =
    input.burnKcalActual != null && burnTargetKcal > input.burnKcalActual + 120;

  const budgetOverKcal =
    direction === 'lose' && input.caloriesEaten > eatTarget
      ? Math.round(input.caloriesEaten - eatTarget)
      : null;

  let detail: string;
  if (direction === 'lose') {
    if (actualEnergyDeltaKcal == null) {
      detail = `Goal: ${kgRemaining} kg to lose ${dateBit}. Eat ~${eatTarget} kcal and burn ~${burnTargetKcal} kcal for ~${requiredEnergyDeltaKcal} kcal/day deficit.`;
    } else if (onTrack) {
      detail = `Within eat target (${eatTarget} kcal) — on pace for ${target} kg ${dateBit}.`;
    } else if (budgetOverKcal != null) {
      detail = `${budgetOverKcal} kcal over eat target (${eatTarget} kcal) for ${target} kg ${dateBit}.`;
    } else if (burnShortfallKcal != null && gapKcal != null && gapKcal > 0) {
      detail = `~${burnShortfallKcal} kcal below plan burn at ${eatTarget} kcal eat — ${gapKcal} kcal behind deficit pace. Add activity, don't cut food.`;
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
    ...pace,
    burnTargetKcal,
    maxEatKcal,
    burnShortfallKcal,
    burnSurplusKcal,
    lowBurnDay,
    budgetOverKcal,
    actualEnergyDeltaKcal,
    gapKcal,
    onTrack,
    detail,
  };
}
