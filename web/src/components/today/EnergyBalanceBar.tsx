import type { EnergyBalance } from '../../lib/api';

export function EnergyBalanceBar({ balance }: { balance: EnergyBalance }) {
  const hasBurn = balance.caloriesBurned != null && balance.burnedPct != null;
  const net = balance.netKcal;
  const bandClass = balance.band ?? 'pending';
  const goal = balance.goal;

  return (
    <div className={`ebb ebb-tone-${balance.tone} ebb-band-${bandClass}`}>
      <div className="ebb-head">
        <span className="ebb-title">Energy balance</span>
        <span className="ebb-values">
          {hasBurn ? (
            <>
              <strong>{balance.caloriesEaten}</strong>
              <span className="ebb-muted"> eaten</span>
              <span className="ebb-sep">·</span>
              <strong>{balance.caloriesBurned}</strong>
              <span className="ebb-muted"> WHOOP burn</span>
            </>
          ) : (
            <>
              <strong>{balance.caloriesEaten}</strong>
              <span className="ebb-muted"> / {balance.caloriesTarget} kcal</span>
            </>
          )}
        </span>
      </div>

      {goal && (
        <div className="ebb-goal-row">
          <span className={`ebb-goal-chip ebb-goal-${goal.direction}`}>
            {goal.direction === 'lose' ? 'Fat loss' : 'Muscle gain'} goal
          </span>
          <span className="ebb-goal-meta">
            {goal.kgRemaining} kg → {goal.targetWeightKg} kg
            {goal.targetDate && goal.daysRemaining != null && (
              <span className="ebb-muted"> · {goal.daysRemaining}d left</span>
            )}
          </span>
        </div>
      )}

      {goal && (
        <div className="ebb-goal-targets">
          <div className="ebb-goal-stat">
            <span className="ebb-goal-stat-label">
              {goal.direction === 'lose' ? 'Deficit needed' : 'Surplus needed'}
            </span>
            <strong>
              {goal.direction === 'lose'
                ? goal.requiredEnergyDeltaKcal
                : Math.abs(goal.requiredEnergyDeltaKcal)}{' '}
              kcal/day
            </strong>
          </div>
          <div className="ebb-goal-stat">
            <span className="ebb-goal-stat-label">Burn target</span>
            <strong>{goal.burnTargetKcal} kcal</strong>
          </div>
          {goal.maxEatKcal != null && (
            <div className="ebb-goal-stat">
              <span className="ebb-goal-stat-label">Max eat today</span>
              <strong>{goal.maxEatKcal} kcal</strong>
            </div>
          )}
        </div>
      )}

      <div className="ebb-track" role="img" aria-label={balanceAriaLabel(balance)}>
        {hasBurn && (
          <div
            className="ebb-fill ebb-fill-burned"
            style={{ width: `${balance.burnedPct}%` }}
          />
        )}
        <div
          className="ebb-fill ebb-fill-eaten"
          style={{ width: `${balance.eatenPct}%` }}
        />
        {hasBurn && (
          <div
            className="ebb-tick ebb-tick-burned"
            style={{ left: `${balance.burnedPct}%` }}
            title={`WHOOP burn ${balance.caloriesBurned} kcal`}
          />
        )}
        {balance.burnTargetPct != null && (
          <div
            className="ebb-tick ebb-tick-burn-target"
            style={{ left: `${balance.burnTargetPct}%` }}
            title={`Burn target ${goal?.burnTargetKcal ?? ''} kcal`}
          />
        )}
        <div
          className="ebb-tick ebb-tick-target"
          style={{ left: `${balance.targetPct}%` }}
          title={`Eat target ${balance.caloriesTarget} kcal`}
        />
      </div>

      <div className="ebb-legend">
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-eaten" /> Eaten
        </span>
        {hasBurn && (
          <span className="ebb-legend-item">
            <span className="ebb-swatch ebb-swatch-burned" /> WHOOP burn
          </span>
        )}
        {goal && (
          <span className="ebb-legend-item">
            <span className="ebb-swatch ebb-swatch-burn-target" /> Burn target
          </span>
        )}
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-target" /> Eat target
        </span>
      </div>

      <p className="ebb-impact">
        {net != null ? (
          <span className={`ebb-net ebb-net-${bandClass}${goal?.onTrack ? ' ebb-net-on-track' : ''}`}>
            {net > 0 ? '+' : ''}
            {net} kcal {bandClass === 'pending' ? '' : bandClass}
            {goal?.gapKcal != null && goal.gapKcal > ON_TRACK_TOLERANCE && (
              <span className="ebb-gap"> · {goal.gapKcal} kcal off pace</span>
            )}
          </span>
        ) : (
          <span className="ebb-impact-head">{balance.headline}</span>
        )}
        <span className="ebb-impact-detail">{balance.detail}</span>
      </p>
    </div>
  );
}

const ON_TRACK_TOLERANCE = 80;

function balanceAriaLabel(balance: EnergyBalance): string {
  const goal = balance.goal;
  const goalBit = goal
    ? ` Goal ${goal.kgRemaining} kg ${goal.direction} to ${goal.targetWeightKg} kg, ${goal.requiredEnergyDeltaKcal} kcal daily energy delta, burn target ${goal.burnTargetKcal}.`
    : '';

  if (balance.caloriesBurned == null) {
    return `Energy balance: ${balance.caloriesEaten} calories eaten of ${balance.caloriesTarget} target.${goalBit} ${balance.detail}`;
  }
  const net = balance.netKcal ?? 0;
  const dir = net < 0 ? 'deficit' : net > 0 ? 'surplus' : 'balanced';
  return `Energy balance: ${balance.caloriesEaten} eaten versus ${balance.caloriesBurned} WHOOP burn, ${Math.abs(net)} calorie ${dir}.${goalBit} ${balance.detail}`;
}
