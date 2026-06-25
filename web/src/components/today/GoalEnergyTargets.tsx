import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { formatBurnTargetHint } from './activityPace';

export function GoalEnergyTargets({
  balance,
  burn,
}: {
  balance: EnergyBalance;
  burn?: CalorieBurnSummary | null;
}) {
  const goal = balance.goal;
  if (!goal) return null;

  const hasBurn = balance.caloriesBurned != null && balance.burnedPct != null;
  const showCap = goal.direction === 'lose' && goal.maxEatKcal != null;
  const burnHint = showCap && hasBurn ? formatBurnTargetHint(balance, burn) : null;

  return (
    <div className={`ebb-goal-targets cal-burn-goal-targets${showCap ? ' ebb-goal-targets-cap' : ''}`}>
      <div className="ebb-goal-stat">
        <span className="ebb-goal-stat-label">
          {goal.direction === 'lose' ? 'Deficit pace' : 'Surplus pace'}
        </span>
        <strong>
          {goal.direction === 'lose'
            ? goal.requiredEnergyDeltaKcal
            : Math.abs(goal.requiredEnergyDeltaKcal)}{' '}
          kcal/day
        </strong>
        <span className="ebb-goal-stat-hint">{goal.paceLabel} · from your goal</span>
      </div>

      {showCap && (
        <div className="ebb-goal-stat ebb-goal-stat-primary">
          <span className="ebb-goal-stat-label">Today&apos;s burn target</span>
          <strong>{goal.burnTargetKcal.toLocaleString()} kcal</strong>
          {burnHint && <span className="ebb-goal-stat-hint">{burnHint}</span>}
        </div>
      )}

      {goal.direction === 'gain' && goal.maxEatKcal != null && !showCap && (
        <div className="ebb-goal-stat">
          <span className="ebb-goal-stat-label">Min eat today</span>
          <strong>{goal.maxEatKcal} kcal</strong>
        </div>
      )}
    </div>
  );
}
