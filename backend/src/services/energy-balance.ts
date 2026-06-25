import { hyphenToUnderscore } from '@ai-fitness-os/shared';
import { computeGoalEnergyPlan, type GoalEnergyPlan } from './goal-energy-plan';

export type EnergyBalanceBand = 'deficit' | 'surplus' | 'neutral';
export type EnergyBalanceTone = 'positive' | 'caution' | 'neutral' | 'warning';

export interface EnergyBalanceInput {
  today?: string;
  caloriesEaten: number;
  caloriesTarget: number;
  /** WHOOP burn so far today. */
  whoopBurnKcal: number | null;
  /** Projected end-of-day WHOOP when baseline is extrapolated. */
  whoopBurnProjectedKcal?: number | null;
  /** Raw baseline extrapolated to 24h (before NEAT+TEF ×1.2). */
  baselineBurnExtrapolatedKcal?: number | null;
  /** Baseline × 1.2 NEAT+TEF projection - used with activities for fat-loss cap. */
  baselineBurnProjectedKcal?: number | null;
  /** Activity calories logged so far (added on top of baseline projection). */
  activityBurnKcal?: number | null;
  whoopConnected: boolean;
  phase: string | null;
  proteinEaten: number;
  proteinTarget: number;
  currentWeightKg?: number | null;
  targetWeightKg?: number | null;
  targetDate?: string | null;
}

export interface EnergyBalanceResult {
  caloriesBurned: number | null;
  caloriesEaten: number;
  caloriesTarget: number;
  netKcal: number | null;
  band: EnergyBalanceBand | null;
  scaleMax: number;
  eatenPct: number;
  burnedPct: number | null;
  burnedProjectedPct: number | null;
  targetPct: number;
  burnTargetPct: number | null;
  maxEatPct: number | null;
  lowBurnDay: boolean;
  /** WHOOP burn accumulated so far (before projection). */
  caloriesBurnedSoFar: number | null;
  /** Projected end-of-day burn (baseline extrapolated + activity calories so far). */
  caloriesBurnedProjected: number | null;
  /** NEAT+TEF projection (baseline extrapolated × 1.2). */
  baselineBurnProjectedKcal: number | null;
  /** Raw baseline extrapolated to midnight (before ×1.2). */
  baselineBurnExtrapolatedKcal: number | null;
  /** Activity calories included in the projected total. */
  activityBurnKcal: number | null;
  burnedBaselineExtrapolatedPct: number | null;
  burnedBaselineProjectedPct: number | null;
  burnedActivityProjectedPct: number | null;
  /** True when goal pacing uses projected burn, not just so far. */
  usingProjectedBurn: boolean;
  /** True when baseline / NEAT+TEF projection exists for the burn bar (independent of pacing gate). */
  hasBurnProjection: boolean;
  whoopConnected: boolean;
  headline: string;
  detail: string;
  tone: EnergyBalanceTone;
  goal: GoalEnergyPlan | null;
}

const NEUTRAL_KCAL = 120;

function normalizePhase(phase: string | null): string {
  return hyphenToUnderscore(phase ?? 'maintain');
}

function proteinRatio(eaten: number, target: number): number {
  if (target <= 0) return 1;
  return eaten / target;
}

function buildImpactCopy(
  net: number,
  band: EnergyBalanceBand,
  phase: string,
  proteinPct: number
): { headline: string; detail: string; tone: EnergyBalanceTone } {
  const abs = Math.abs(net);
  const proteinLow = proteinPct < 0.75;
  const proteinOk = proteinPct >= 0.9;

  if (phase === 'cut') {
    if (band === 'deficit') {
      if (abs > 700 || (abs > 450 && proteinLow)) {
        return {
          headline: `${abs} kcal deficit`,
          detail: proteinLow
            ? 'Aggressive deficit with low protein. Higher muscle-loss risk. Prioritize protein.'
            : 'Large deficit. Good for fat loss, but watch recovery and protein.',
          tone: proteinLow ? 'warning' : 'caution',
        };
      }
      if (abs >= 180) {
        return {
          headline: `${abs} kcal deficit`,
          detail: proteinOk
            ? 'Solid deficit for fat loss while training.'
            : 'On track for fat loss. Bump protein to protect muscle.',
          tone: 'positive',
        };
      }
      return {
        headline: `${abs} kcal deficit`,
        detail: 'Mild deficit. Steady fat loss without stalling recovery.',
        tone: 'neutral',
      };
    }
    if (band === 'surplus') {
      return {
        headline: `${abs} kcal surplus`,
        detail: 'Eating above WHOOP burn slows fat loss in a cut.',
        tone: 'caution',
      };
    }
    return {
      headline: 'Near energy balance',
      detail: 'Maintenance intake today. Fat loss will be minimal.',
      tone: 'neutral',
    };
  }

  if (phase === 'lean_bulk') {
    if (band === 'surplus') {
      if (abs > 450) {
        return {
          headline: `${abs} kcal surplus`,
          detail: proteinOk
            ? 'Large surplus. Supports muscle but expect more fat gain.'
            : 'Large surplus without enough protein. Mostly fat gain, not muscle.',
          tone: proteinOk ? 'caution' : 'warning',
        };
      }
      if (abs >= 120) {
        return {
          headline: `${abs} kcal surplus`,
          detail: 'Lean surplus zone. Good for muscle gain with controlled fat.',
          tone: 'positive',
        };
      }
      return {
        headline: `${abs} kcal surplus`,
        detail: 'Small surplus. Modest muscle support; room for another meal.',
        tone: 'neutral',
      };
    }
    if (band === 'deficit') {
      return {
        headline: `${abs} kcal deficit`,
        detail: 'Under burn today. Harder to add muscle on a lean bulk.',
        tone: 'caution',
      };
    }
    return {
      headline: 'Near energy balance',
      detail: 'Recomp-style intake. Maintain weight, nudge muscle with training.',
      tone: 'neutral',
    };
  }

  if (phase === 'recomp') {
    if (band === 'deficit' && abs > 250) {
      return {
        headline: `${abs} kcal deficit`,
        detail: proteinOk
          ? 'Moderate deficit. Can recomp if protein and lifts stay strong.'
          : 'Deficit without enough protein. Muscle gain unlikely today.',
        tone: proteinOk ? 'neutral' : 'warning',
      };
    }
    if (band === 'surplus' && abs > 250) {
      return {
        headline: `${abs} kcal surplus`,
        detail: 'Surplus helps muscle but adds fat during recomp. Keep it small.',
        tone: 'caution',
      };
    }
    return {
      headline: band === 'neutral' ? 'Near energy balance' : `${abs} kcal ${band}`,
      detail: proteinOk
        ? 'Balanced intake. Ideal band to trade fat for muscle slowly.'
        : 'Energy is close. Hit protein target to favor muscle over fat.',
      tone: 'positive',
    };
  }

  // maintain / default
  if (band === 'surplus' && abs > 200) {
    return {
      headline: `${abs} kcal surplus`,
      detail: 'Above burn. Gradual weight gain if this pattern holds.',
      tone: 'caution',
    };
  }
  if (band === 'deficit' && abs > 200) {
    return {
      headline: `${abs} kcal deficit`,
      detail: 'Below burn. Gradual weight loss if this pattern holds.',
      tone: 'caution',
    };
  }
  return {
    headline: band === 'neutral' ? 'Near energy balance' : `${abs} kcal ${band}`,
    detail: 'Matched to maintenance. Weight should stay stable.',
    tone: 'positive',
  };
}

export function computeEnergyBalance(input: EnergyBalanceInput): EnergyBalanceResult {
  const eaten = Math.max(0, Math.round(input.caloriesEaten));
  const target = Math.max(0, Math.round(input.caloriesTarget));
  const burnedSoFar =
    input.whoopBurnKcal != null && Number.isFinite(input.whoopBurnKcal)
      ? Math.max(0, Math.round(input.whoopBurnKcal))
      : null;
  const activityBurn =
    input.activityBurnKcal != null && Number.isFinite(input.activityBurnKcal)
      ? Math.max(0, Math.round(input.activityBurnKcal))
      : 0;
  const baselineProjected =
    input.baselineBurnProjectedKcal != null && Number.isFinite(input.baselineBurnProjectedKcal)
      ? Math.max(0, Math.round(input.baselineBurnProjectedKcal))
      : null;
  const baselineExtrapolated =
    input.baselineBurnExtrapolatedKcal != null && Number.isFinite(input.baselineBurnExtrapolatedKcal)
      ? Math.max(0, Math.round(input.baselineBurnExtrapolatedKcal))
      : null;
  const burnedProjected =
    baselineProjected != null
      ? baselineProjected + activityBurn
      : input.whoopBurnProjectedKcal != null && Number.isFinite(input.whoopBurnProjectedKcal)
        ? Math.max(0, Math.round(input.whoopBurnProjectedKcal))
        : null;
  const usingProjectedBurn =
    burnedProjected != null &&
    burnedSoFar != null &&
    burnedProjected > burnedSoFar + 40;
  const hasBurnProjection =
    baselineProjected != null || baselineExtrapolated != null;
  const burnedForPacing = usingProjectedBurn ? burnedProjected : burnedSoFar;

  const goal = computeGoalEnergyPlan({
    today: input.today ?? new Date().toISOString().slice(0, 10),
    phase: input.phase,
    currentWeightKg: input.currentWeightKg ?? null,
    targetWeightKg: input.targetWeightKg ?? null,
    targetDate: input.targetDate ?? null,
    caloriesTarget: target,
    caloriesEaten: eaten,
    burnKcalForCap: burnedForPacing,
    burnKcalActual: burnedSoFar,
  });

  const burnTargetKcal = goal?.burnTargetKcal ?? null;
  const lowBurnDay = Boolean(
    goal && burnedForPacing != null && burnTargetKcal != null && burnedForPacing < burnTargetKcal - 120
  );
  const scaleMax =
    Math.max(
      eaten,
      burnedSoFar ?? 0,
      burnedProjected ?? 0,
      burnedForPacing ?? 0,
      baselineExtrapolated ?? 0,
      baselineProjected ?? 0,
      target,
      goal?.maxEatKcal ?? 0,
      lowBurnDay ? 0 : burnTargetKcal ?? 0,
      400
    ) * 1.08;
  const eatenPct = scaleMax > 0 ? Math.min(100, (eaten / scaleMax) * 100) : 0;
  const burnedPct =
    burnedSoFar != null && scaleMax > 0 ? Math.min(100, (burnedSoFar / scaleMax) * 100) : null;
  const burnedProjectedPct =
    burnedProjected != null && scaleMax > 0
      ? Math.min(100, (burnedProjected / scaleMax) * 100)
      : null;
  const burnedBaselineExtrapolatedPct =
    baselineExtrapolated != null && scaleMax > 0
      ? Math.min(100, (baselineExtrapolated / scaleMax) * 100)
      : null;
  const burnedBaselineProjectedPct =
    baselineProjected != null && scaleMax > 0
      ? Math.min(100, (baselineProjected / scaleMax) * 100)
      : null;
  const burnedActivityProjectedPct =
    activityBurn > 0 &&
    burnedProjectedPct != null &&
    burnedBaselineProjectedPct != null &&
    scaleMax > 0
      ? Math.min(100, Math.max(0, burnedProjectedPct - burnedBaselineProjectedPct))
      : activityBurn > 0 && scaleMax > 0
        ? Math.min(100, (activityBurn / scaleMax) * 100)
        : null;
  const targetPct = scaleMax > 0 ? Math.min(100, (target / scaleMax) * 100) : 0;
  const maxEatPct =
    goal?.maxEatKcal != null && scaleMax > 0
      ? Math.min(100, (goal.maxEatKcal / scaleMax) * 100)
      : null;
  const burnTargetPct =
    !lowBurnDay && burnTargetKcal != null && scaleMax > 0
      ? Math.min(100, (burnTargetKcal / scaleMax) * 100)
      : null;

  if (burnedSoFar == null) {
    return {
      caloriesBurned: null,
      caloriesEaten: eaten,
      caloriesTarget: target,
      netKcal: null,
      band: null,
      scaleMax,
      eatenPct,
      burnedPct: null,
      burnedProjectedPct: null,
      targetPct,
      burnTargetPct,
      maxEatPct,
      lowBurnDay,
      caloriesBurnedSoFar: null,
      caloriesBurnedProjected: null,
      baselineBurnProjectedKcal: null,
      baselineBurnExtrapolatedKcal: null,
      activityBurnKcal: activityBurn > 0 ? activityBurn : null,
      burnedBaselineExtrapolatedPct: null,
      burnedBaselineProjectedPct: null,
      burnedActivityProjectedPct: null,
      usingProjectedBurn: false,
      hasBurnProjection: false,
      whoopConnected: input.whoopConnected,
      headline: input.whoopConnected ? 'WHOOP burn syncing' : 'Connect WHOOP',
      detail: goal?.detail
        ?? (input.whoopConnected
          ? 'Calorie burn will appear after your cycle syncs.'
          : `Log food vs ${target} kcal target until WHOOP burn is available.`),
      tone: 'neutral',
      goal,
    };
  }

  const net = eaten - burnedSoFar;
  const band: EnergyBalanceBand =
    net <= -NEUTRAL_KCAL ? 'deficit' : net >= NEUTRAL_KCAL ? 'surplus' : 'neutral';
  const phase = normalizePhase(input.phase);
  const impact = buildImpactCopy(net, band, phase, proteinRatio(input.proteinEaten, input.proteinTarget));

  let detail = goal?.detail ?? impact.detail;
  if (usingProjectedBurn && burnedProjected != null && goal?.direction === 'lose') {
    const baselineBit =
      baselineExtrapolated != null && baselineProjected != null
        ? `~${baselineExtrapolated} kcal baseline → ~${baselineProjected} NEAT+TEF`
        : baselineProjected != null
          ? `~${baselineProjected} kcal NEAT+TEF`
          : `~${burnedProjected} kcal projected burn`;
    const activityBit =
      activityBurn > 0 ? ` + ${activityBurn} kcal activities` : '';
    detail = `${detail} Projected burn ${baselineBit}${activityBit} tonight.`;
  }
  let tone = impact.tone;
  if (goal && goal.actualEnergyDeltaKcal != null) {
    if (goal.onTrack) tone = 'positive';
    else if (goal.gapKcal != null && goal.gapKcal > 150) tone = 'caution';
    if (goal.direction === 'lose' && band === 'surplus') tone = 'warning';
    if (goal.direction === 'gain' && band === 'deficit') tone = 'caution';
  }

  return {
    caloriesBurned: burnedSoFar,
    caloriesEaten: eaten,
    caloriesTarget: target,
    netKcal: net,
    band,
    scaleMax,
    eatenPct,
    burnedPct,
    burnedProjectedPct,
    targetPct,
    burnTargetPct,
    maxEatPct,
    lowBurnDay,
    caloriesBurnedSoFar: burnedSoFar,
    caloriesBurnedProjected: burnedProjected,
    baselineBurnProjectedKcal: baselineProjected,
    baselineBurnExtrapolatedKcal: baselineExtrapolated,
    activityBurnKcal: activityBurn > 0 ? activityBurn : null,
    burnedBaselineExtrapolatedPct,
    burnedBaselineProjectedPct,
    burnedActivityProjectedPct,
    usingProjectedBurn,
    hasBurnProjection,
    whoopConnected: input.whoopConnected,
    headline: impact.headline,
    detail,
    tone,
    goal,
  };
}
