import { computeGoalEnergyPlan, type GoalEnergyPlan } from './goal-energy-plan';

export type EnergyBalanceBand = 'deficit' | 'surplus' | 'neutral';
export type EnergyBalanceTone = 'positive' | 'caution' | 'neutral' | 'warning';

export interface EnergyBalanceInput {
  today?: string;
  caloriesEaten: number;
  caloriesTarget: number;
  whoopBurnKcal: number | null;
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
  targetPct: number;
  burnTargetPct: number | null;
  whoopConnected: boolean;
  headline: string;
  detail: string;
  tone: EnergyBalanceTone;
  goal: GoalEnergyPlan | null;
}

const NEUTRAL_KCAL = 120;

function normalizePhase(phase: string | null): string {
  return (phase ?? 'maintain').replace(/-/g, '_');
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
            ? 'Aggressive deficit with low protein — higher muscle-loss risk. Prioritize protein.'
            : 'Large deficit — good for fat loss, but watch recovery and protein.',
          tone: proteinLow ? 'warning' : 'caution',
        };
      }
      if (abs >= 180) {
        return {
          headline: `${abs} kcal deficit`,
          detail: proteinOk
            ? 'Solid deficit for fat loss while training.'
            : 'On track for fat loss — bump protein to protect muscle.',
          tone: 'positive',
        };
      }
      return {
        headline: `${abs} kcal deficit`,
        detail: 'Mild deficit — steady fat loss without stalling recovery.',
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
      detail: 'Maintenance intake today — fat loss will be minimal.',
      tone: 'neutral',
    };
  }

  if (phase === 'lean_bulk') {
    if (band === 'surplus') {
      if (abs > 450) {
        return {
          headline: `${abs} kcal surplus`,
          detail: proteinOk
            ? 'Large surplus — supports muscle but expect more fat gain.'
            : 'Large surplus without enough protein — mostly fat gain, not muscle.',
          tone: proteinOk ? 'caution' : 'warning',
        };
      }
      if (abs >= 120) {
        return {
          headline: `${abs} kcal surplus`,
          detail: 'Lean surplus zone — good for muscle gain with controlled fat.',
          tone: 'positive',
        };
      }
      return {
        headline: `${abs} kcal surplus`,
        detail: 'Small surplus — modest muscle support; room for another meal.',
        tone: 'neutral',
      };
    }
    if (band === 'deficit') {
      return {
        headline: `${abs} kcal deficit`,
        detail: 'Under burn today — harder to add muscle on a lean bulk.',
        tone: 'caution',
      };
    }
    return {
      headline: 'Near energy balance',
      detail: 'Recomp-style intake — maintain weight, nudge muscle with training.',
      tone: 'neutral',
    };
  }

  if (phase === 'recomp') {
    if (band === 'deficit' && abs > 250) {
      return {
        headline: `${abs} kcal deficit`,
        detail: proteinOk
          ? 'Moderate deficit — can recomp if protein and lifts stay strong.'
          : 'Deficit without enough protein — muscle gain unlikely today.',
        tone: proteinOk ? 'neutral' : 'warning',
      };
    }
    if (band === 'surplus' && abs > 250) {
      return {
        headline: `${abs} kcal surplus`,
        detail: 'Surplus helps muscle but adds fat during recomp — keep it small.',
        tone: 'caution',
      };
    }
    return {
      headline: band === 'neutral' ? 'Near energy balance' : `${abs} kcal ${band}`,
      detail: proteinOk
        ? 'Balanced intake — ideal band to trade fat for muscle slowly.'
        : 'Energy is close — hit protein target to favor muscle over fat.',
      tone: 'positive',
    };
  }

  // maintain / default
  if (band === 'surplus' && abs > 200) {
    return {
      headline: `${abs} kcal surplus`,
      detail: 'Above burn — gradual weight gain if this pattern holds.',
      tone: 'caution',
    };
  }
  if (band === 'deficit' && abs > 200) {
    return {
      headline: `${abs} kcal deficit`,
      detail: 'Below burn — gradual weight loss if this pattern holds.',
      tone: 'caution',
    };
  }
  return {
    headline: band === 'neutral' ? 'Near energy balance' : `${abs} kcal ${band}`,
    detail: 'Matched to maintenance — weight should stay stable.',
    tone: 'positive',
  };
}

export function computeEnergyBalance(input: EnergyBalanceInput): EnergyBalanceResult {
  const eaten = Math.max(0, Math.round(input.caloriesEaten));
  const target = Math.max(0, Math.round(input.caloriesTarget));
  const burned =
    input.whoopBurnKcal != null && Number.isFinite(input.whoopBurnKcal)
      ? Math.max(0, Math.round(input.whoopBurnKcal))
      : null;

  const goal = computeGoalEnergyPlan({
    today: input.today ?? new Date().toISOString().slice(0, 10),
    phase: input.phase,
    currentWeightKg: input.currentWeightKg ?? null,
    targetWeightKg: input.targetWeightKg ?? null,
    targetDate: input.targetDate ?? null,
    caloriesTarget: target,
    caloriesEaten: eaten,
    whoopBurnKcal: burned,
  });

  const burnTargetKcal = goal?.burnTargetKcal ?? null;
  const scaleMax =
    Math.max(eaten, burned ?? 0, target, burnTargetKcal ?? 0, 400) * 1.08;
  const eatenPct = scaleMax > 0 ? Math.min(100, (eaten / scaleMax) * 100) : 0;
  const burnedPct = burned != null && scaleMax > 0 ? Math.min(100, (burned / scaleMax) * 100) : null;
  const targetPct = scaleMax > 0 ? Math.min(100, (target / scaleMax) * 100) : 0;
  const burnTargetPct =
    burnTargetKcal != null && scaleMax > 0
      ? Math.min(100, (burnTargetKcal / scaleMax) * 100)
      : null;

  if (burned == null) {
    return {
      caloriesBurned: null,
      caloriesEaten: eaten,
      caloriesTarget: target,
      netKcal: null,
      band: null,
      scaleMax,
      eatenPct,
      burnedPct: null,
      targetPct,
      burnTargetPct,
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

  const net = eaten - burned;
  const band: EnergyBalanceBand =
    net <= -NEUTRAL_KCAL ? 'deficit' : net >= NEUTRAL_KCAL ? 'surplus' : 'neutral';
  const phase = normalizePhase(input.phase);
  const impact = buildImpactCopy(net, band, phase, proteinRatio(input.proteinEaten, input.proteinTarget));

  let detail = goal?.detail ?? impact.detail;
  let tone = impact.tone;
  if (goal && goal.actualEnergyDeltaKcal != null) {
    if (goal.onTrack) tone = 'positive';
    else if (goal.gapKcal != null && goal.gapKcal > 150) tone = 'caution';
    if (goal.direction === 'lose' && band === 'surplus') tone = 'warning';
    if (goal.direction === 'gain' && band === 'deficit') tone = 'caution';
  }

  return {
    caloriesBurned: burned,
    caloriesEaten: eaten,
    caloriesTarget: target,
    netKcal: net,
    band,
    scaleMax,
    eatenPct,
    burnedPct,
    targetPct,
    burnTargetPct,
    whoopConnected: input.whoopConnected,
    headline: impact.headline,
    detail,
    tone,
    goal,
  };
}
