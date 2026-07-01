import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { formatBurnTargetHint } from './activityPace';

export function GoalEnergyTargets({
  balance,
  burn,
  omitBurnHint = false,
}: {
  balance: EnergyBalance;
  burn?: CalorieBurnSummary | null;
  omitBurnHint?: boolean;
}) {
  const goal = balance.goal;
  if (!goal) return null;

  const hasBurn = balance.caloriesBurned != null && balance.burnedPct != null;
  const showCap = goal.direction === 'lose' && goal.maxEatKcal != null;
  const burnHint = showCap && hasBurn ? formatBurnTargetHint(balance, burn) : null;
  const burnSurplus = goal.burnSurplusKcal;
  const paceLabel = goal.paceLabel ? `${goal.paceLabel} · from your goal` : 'from your goal';
  const deficitValue =
    goal.direction === 'lose'
      ? `${goal.requiredEnergyDeltaKcal} kcal/day`
      : `${Math.abs(goal.requiredEnergyDeltaKcal)} kcal/day`;

  return (
    <div
      className={`cal-burn-targets ebb-goal-targets cal-burn-goal-targets${showCap ? ' ebb-goal-targets-cap' : ''}`}
    >
      <div className="ebb-goal-stat cal-burn-target-stat" title={paceLabel}>
        <span className="ebb-goal-stat-label">
          {goal.direction === 'lose' ? 'Deficit pace' : 'Surplus pace'}
        </span>
        <strong>{deficitValue}</strong>
        <span className="ebb-goal-stat-hint cal-burn-target-detail">{paceLabel}</span>
      </div>

      {showCap && (
        <div
          className={`ebb-goal-stat ebb-goal-stat-primary cal-burn-target-stat${burnSurplus != null && burnSurplus > 40 ? ' cal-burn-target-stat-met' : ''}`}
          title={burnHint && !omitBurnHint ? burnHint : undefined}
        >
          <span className="ebb-goal-stat-label">Today&apos;s burn target</span>
          <strong>{goal.burnTargetKcal.toLocaleString()} kcal</strong>
          {burnSurplus != null && burnSurplus > 40 && (
            <span className="cal-burn-target-surplus">+{burnSurplus.toLocaleString()} over</span>
          )}
          {burnHint && !omitBurnHint && (
            <span className="ebb-goal-stat-hint cal-burn-target-detail">{burnHint}</span>
          )}
        </div>
      )}

      {goal.direction === 'gain' && goal.maxEatKcal != null && !showCap && (
        <div className="ebb-goal-stat cal-burn-target-stat">
          <span className="ebb-goal-stat-label">Min eat today</span>
          <strong>{goal.maxEatKcal} kcal</strong>
        </div>
      )}
    </div>
  );
}
