import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';

export interface ActivityPace {
  /** Activity kcal needed tonight: burn target − NEAT+TEF projected (or WHOOP gap when stale). */
  activityNeededKcal: number;
  activityLoggedKcal: number;
  activityRemainingKcal: number;
  neatTefProjectedKcal: number;
  burnTargetKcal: number;
  /** NEAT+TEF / total burn already hit today's burn target. */
  burnTargetMet?: boolean;
  /** Projected or actual burn above burn target. */
  burnOverKcal?: number | null;
}

export type ActivityPaceBurnSource =
  | Pick<CalorieBurnSummary, 'projection' | 'whoopTotalKcal' | 'activitiesTotalKcal'>
  | null
  | undefined;

function resolveNeatTefProjected(
  balance: EnergyBalance,
  burn?: ActivityPaceBurnSource
): number | null {
  return (
    balance.baselineBurnProjectedKcal ??
    burn?.projection?.baselineProjectedKcal ??
    null
  );
}

function hasBurnProjectionData(balance: EnergyBalance, burn?: ActivityPaceBurnSource): boolean {
  if (balance.hasBurnProjection) return true;
  if (balance.baselineBurnProjectedKcal != null || balance.baselineBurnExtrapolatedKcal != null) {
    return true;
  }
  return burn?.projection != null;
}

function activityLoggedKcal(balance: EnergyBalance, burn?: ActivityPaceBurnSource): number {
  return (
    balance.activityBurnKcal ??
    burn?.activitiesTotalKcal ??
    burn?.projection?.activitiesTotalKcal ??
    0
  );
}

function burnSoFarKcal(balance: EnergyBalance, burn?: ActivityPaceBurnSource): number | null {
  const kcal =
    balance.caloriesBurned ??
    burn?.whoopTotalKcal ??
    burn?.projection?.whoopSoFarKcal ??
    null;
  return kcal != null && kcal > 0 ? kcal : null;
}

function resolveBurnOverKcal(
  balance: EnergyBalance,
  burnTarget: number,
  burnSoFar: number | null,
  neatTef: number | null
): number | null {
  const fromGoal = balance.goal?.burnSurplusKcal;
  if (fromGoal != null && fromGoal > 40) return fromGoal;

  const projected =
    balance.caloriesBurnedProjected ?? burnSoFar ?? neatTef ?? null;
  if (projected != null && projected > burnTarget + 40) {
    return Math.round(projected - burnTarget);
  }
  return null;
}

export function computeActivityPace(
  balance: EnergyBalance,
  burn?: ActivityPaceBurnSource
): ActivityPace | null {
  const goal = balance.goal;
  if (!goal || goal.direction !== 'lose') return null;

  const burnTarget = goal.burnTargetKcal;
  const activityLogged = activityLoggedKcal(balance, burn);
  const burnSoFar = burnSoFarKcal(balance, burn);

  if (!hasBurnProjectionData(balance, burn)) {
    const burnOver = resolveBurnOverKcal(balance, burnTarget, burnSoFar, null);
    if (burnSoFar != null && burnTarget <= burnSoFar) {
      if (activityLogged <= 0 && burnOver == null) return null;
      return {
        activityNeededKcal: activityLogged > 0 ? activityLogged : burnTarget,
        activityLoggedKcal: activityLogged,
        activityRemainingKcal: 0,
        neatTefProjectedKcal: Math.max(0, burnSoFar - activityLogged),
        burnTargetKcal: burnTarget,
        burnTargetMet: true,
        burnOverKcal: burnOver ?? Math.max(0, burnSoFar - burnTarget),
      };
    }
    if (burnSoFar == null) return null;
    const activityNeeded = burnTarget - burnSoFar;
    return {
      activityNeededKcal: activityNeeded,
      activityLoggedKcal: activityLogged,
      activityRemainingKcal: Math.max(0, activityNeeded - activityLogged),
      neatTefProjectedKcal: Math.max(0, burnSoFar - activityLogged),
      burnTargetKcal: burnTarget,
      burnOverKcal: resolveBurnOverKcal(balance, burnTarget, burnSoFar, null),
    };
  }

  const neatTef = resolveNeatTefProjected(balance, burn);
  if (neatTef == null) return null;

  let activityNeeded = Math.max(0, burnTarget - neatTef);

  if (activityNeeded <= 0) {
    const burnOver = resolveBurnOverKcal(balance, burnTarget, burnSoFar, neatTef);
    if (burnSoFar != null && burnTarget <= burnSoFar) {
      if (activityLogged <= 0 && burnOver == null) return null;
      return {
        activityNeededKcal: activityLogged > 0 ? activityLogged : burnTarget,
        activityLoggedKcal: activityLogged,
        activityRemainingKcal: 0,
        neatTefProjectedKcal: neatTef,
        burnTargetKcal: burnTarget,
        burnTargetMet: true,
        burnOverKcal: burnOver ?? Math.max(0, (burnSoFar ?? neatTef) - burnTarget),
      };
    }
    if (burnSoFar == null) return null;
    activityNeeded = Math.max(0, burnTarget - burnSoFar);
  }

  if (activityNeeded <= 0) {
    const burnOver = resolveBurnOverKcal(balance, burnTarget, burnSoFar, neatTef);
    if (activityLogged <= 0 && burnOver == null) return null;
    return {
      activityNeededKcal: activityLogged > 0 ? activityLogged : burnTarget,
      activityLoggedKcal: activityLogged,
      activityRemainingKcal: 0,
      neatTefProjectedKcal: neatTef,
      burnTargetKcal: burnTarget,
      burnTargetMet: true,
      burnOverKcal: burnOver,
    };
  }

  const activityRemaining = Math.max(0, activityNeeded - activityLogged);
  const activityOver = activityLogged - activityNeeded;

  return {
    activityNeededKcal: activityNeeded,
    activityLoggedKcal: activityLogged,
    activityRemainingKcal: activityRemaining,
    neatTefProjectedKcal: neatTef,
    burnTargetKcal: burnTarget,
    burnTargetMet: activityOver > 40,
    burnOverKcal:
      activityOver > 40
        ? activityOver
        : resolveBurnOverKcal(balance, burnTarget, burnSoFar, neatTef),
  };
}

export function formatActivityPaceSummary(pace: ActivityPace): string {
  const { activityLoggedKcal, activityNeededKcal, activityRemainingKcal, burnOverKcal, burnTargetMet } =
    pace;
  const activityOver = activityLoggedKcal - activityNeededKcal;

  if (burnTargetMet) {
    if (activityOver > 40) {
      return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity (${activityOver.toLocaleString()} over)`;
    }
    if (activityLoggedKcal > 0 && burnOverKcal != null && burnOverKcal > 40) {
      return `Target met · ${activityLoggedKcal.toLocaleString()} activity (+${burnOverKcal.toLocaleString()} burn)`;
    }
    if (burnOverKcal != null && burnOverKcal > 40) {
      return `Burn target met · ${burnOverKcal.toLocaleString()} kcal above plan`;
    }
    if (activityLoggedKcal > 0) {
      return `${activityLoggedKcal.toLocaleString()} kcal activity · target met`;
    }
    return 'Burn target met';
  }

  if (activityOver > 40) {
    return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity (${activityOver.toLocaleString()} over)`;
  }
  if (activityRemainingKcal > 40) {
    return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity (${activityRemainingKcal.toLocaleString()} to go)`;
  }
  return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity on pace`;
}

export function formatBurnTargetHint(
  balance: EnergyBalance,
  burn?: ActivityPaceBurnSource
): string | null {
  const goal = balance.goal;
  if (!goal || goal.direction !== 'lose') return null;

  const eatTarget = balance.caloriesTarget;
  const deficit = goal.requiredEnergyDeltaKcal;
  const base = `${eatTarget.toLocaleString()} eat + ${deficit} deficit`;

  const pace = computeActivityPace(balance, burn);
  if (pace != null && hasBurnProjectionData(balance, burn)) {
    const neatTefBit = `~${pace.neatTefProjectedKcal.toLocaleString()} NEAT+TEF`;
    return `${base} · ${neatTefBit} · ${formatActivityPaceSummary(pace)}`;
  }

  const burnTarget = goal.burnTargetKcal;
  const projected =
    hasBurnProjectionData(balance, burn) && balance.caloriesBurnedProjected != null
      ? balance.caloriesBurnedProjected
      : balance.caloriesBurned ?? burn?.whoopTotalKcal ?? null;

  if (projected == null) return base;

  const gap = burnTarget - projected;
  if (gap > 40) {
    return `${base} · ~${projected.toLocaleString()} projected (${Math.round(gap).toLocaleString()} short)`;
  }
  if (gap < -40) {
    return `${base} · ~${projected.toLocaleString()} projected (${Math.abs(Math.round(gap)).toLocaleString()} over)`;
  }
  return `${base} · ~${projected.toLocaleString()} projected`;
}
