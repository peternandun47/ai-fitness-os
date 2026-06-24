import type { EnergyBalance } from '../../lib/api';

export interface ActivityPace {
  /** Activity kcal needed tonight: burn target − NEAT+TEF projected. */
  activityNeededKcal: number;
  activityLoggedKcal: number;
  activityRemainingKcal: number;
  neatTefProjectedKcal: number;
  burnTargetKcal: number;
}

export function computeActivityPace(balance: EnergyBalance): ActivityPace | null {
  const goal = balance.goal;
  if (!goal || goal.direction !== 'lose' || !balance.usingProjectedBurn) return null;

  const neatTef = balance.baselineBurnProjectedKcal;
  if (neatTef == null) return null;

  const burnTarget = goal.burnTargetKcal;
  const activityNeeded = Math.max(0, burnTarget - neatTef);
  if (activityNeeded <= 0) return null;

  const activityLogged = balance.activityBurnKcal ?? 0;
  const activityRemaining = Math.max(0, activityNeeded - activityLogged);

  return {
    activityNeededKcal: activityNeeded,
    activityLoggedKcal: activityLogged,
    activityRemainingKcal: activityRemaining,
    neatTefProjectedKcal: neatTef,
    burnTargetKcal: burnTarget,
  };
}

export function formatActivityPaceSummary(pace: ActivityPace): string {
  const { activityLoggedKcal, activityNeededKcal, activityRemainingKcal } = pace;
  if (activityRemainingKcal > 40) {
    return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity (${activityRemainingKcal.toLocaleString()} to go)`;
  }
  return `${activityLoggedKcal.toLocaleString()} / ${activityNeededKcal.toLocaleString()} activity on pace`;
}

export function formatBurnTargetHint(balance: EnergyBalance): string | null {
  const goal = balance.goal;
  if (!goal || goal.direction !== 'lose') return null;

  const eatTarget = balance.caloriesTarget;
  const deficit = goal.requiredEnergyDeltaKcal;
  const base = `${eatTarget.toLocaleString()} eat + ${deficit} deficit`;

  const pace = computeActivityPace(balance);
  if (pace != null) {
    const neatTefBit = `~${pace.neatTefProjectedKcal.toLocaleString()} NEAT+TEF`;
    return `${base} · ${neatTefBit} · ${formatActivityPaceSummary(pace)}`;
  }

  const burnTarget = goal.burnTargetKcal;
  const projected =
    balance.usingProjectedBurn && balance.caloriesBurnedProjected != null
      ? balance.caloriesBurnedProjected
      : balance.caloriesBurned;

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
