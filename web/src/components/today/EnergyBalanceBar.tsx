import type { EnergyBalance } from '../../lib/api';

export function EnergyBalanceBar({ balance }: { balance: EnergyBalance }) {
  const hasBurn = balance.caloriesBurned != null && balance.burnedPct != null;
  const net = balance.netKcal;
  const bandClass = balance.band ?? 'pending';
  const goal = balance.goal;
  const showCap = goal?.direction === 'lose' && goal.maxEatKcal != null;
  const paceOverKcal =
    goal?.budgetOverKcal ?? (goal?.gapKcal && goal.gapKcal > ON_TRACK_TOLERANCE ? goal.gapKcal : null);

  return (
    <div
      className={`ebb ebb-tone-${balance.tone} ebb-band-${bandClass}${balance.lowBurnDay ? ' ebb-low-burn' : ''}`}
    >
      <div className="ebb-head">
        <span className="ebb-title">Energy balance</span>
        <span className="ebb-values">
          {hasBurn ? (
            <>
              <strong>{balance.caloriesEaten}</strong>
              <span className="ebb-muted"> eaten</span>
              <span className="ebb-sep">·</span>
              <strong>{balance.caloriesBurnedSoFar ?? balance.caloriesBurned}</strong>
              <span className="ebb-muted"> WHOOP</span>
              {balance.usingProjectedBurn && balance.caloriesBurnedProjected != null && (
                <>
                  <span className="ebb-sep">·</span>
                  <strong className="ebb-projected">~{balance.caloriesBurnedProjected}</strong>
                  <span className="ebb-muted"> projected tonight</span>
                </>
              )}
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
        <div className={`ebb-goal-targets${showCap ? ' ebb-goal-targets-cap' : ''}`}>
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
          </div>

          {showCap && (
            <div className="ebb-goal-stat ebb-goal-stat-primary">
              <span className="ebb-goal-stat-label">Today&apos;s fat-loss cap</span>
              <strong>{goal.maxEatKcal} kcal</strong>
              {hasBurn && (
                <span className="ebb-goal-stat-hint">
                  {balance.usingProjectedBurn && balance.caloriesBurnedProjected != null
                    ? `~${balance.caloriesBurnedProjected} projected burn − ${goal.requiredEnergyDeltaKcal} deficit pace`
                    : `${balance.caloriesBurned} WHOOP − ${goal.requiredEnergyDeltaKcal} deficit`}
                </span>
              )}
            </div>
          )}

          {!balance.lowBurnDay && (
            <div className="ebb-goal-stat ebb-goal-stat-muted">
              <span className="ebb-goal-stat-label">Pace burn ref</span>
              <strong>{goal.burnTargetKcal} kcal</strong>
              <span className="ebb-goal-stat-hint">If burn matched plan</span>
            </div>
          )}

          {goal.direction === 'gain' && goal.maxEatKcal != null && !showCap && (
            <div className="ebb-goal-stat">
              <span className="ebb-goal-stat-label">Min eat today</span>
              <strong>{goal.maxEatKcal} kcal</strong>
            </div>
          )}
        </div>
      )}

      {balance.lowBurnDay && goal && !balance.usingProjectedBurn && (
        <p className="ebb-low-burn-note">
          Low-burn day so far — cap uses today&apos;s WHOOP ({balance.caloriesBurned} kcal), not the{' '}
          {goal.burnTargetKcal} kcal plan reference.
        </p>
      )}
      {balance.usingProjectedBurn && balance.caloriesBurnedProjected != null && (
        <p className="ebb-low-burn-note ebb-projection-note">
          Fat-loss cap uses projected burn tonight (~{balance.caloriesBurnedProjected} kcal), not just{' '}
          {balance.caloriesBurnedSoFar ?? balance.caloriesBurned} kcal so far.
        </p>
      )}

      <EnergyBalanceViz balance={balance} hasBurn={hasBurn} showCap={Boolean(showCap)} />

      <p className="ebb-impact">
        {net != null ? (
          <span className={`ebb-net ebb-net-${bandClass}${goal?.onTrack ? ' ebb-net-on-track' : ''}`}>
            {net > 0 ? '+' : ''}
            {net} kcal {bandClass === 'pending' ? '' : bandClass}
            {paceOverKcal != null && !goal?.onTrack && (
              <span className="ebb-gap"> · {paceOverKcal} kcal over today&apos;s cap</span>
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

function EnergyBalanceViz({
  balance,
  hasBurn,
  showCap,
}: {
  balance: EnergyBalance;
  hasBurn: boolean;
  showCap: boolean;
}) {
  const goal = balance.goal;
  const cap = goal?.maxEatKcal ?? null;
  const eaten = balance.caloriesEaten;
  const burn = balance.caloriesBurned;
  const scale = balance.scaleMax;

  const pct = (n: number) => (scale > 0 ? Math.min(100, (n / scale) * 100) : 0);
  const eatenPct = balance.eatenPct;
  const burnPct = balance.burnedPct ?? 0;
  const burnProjectedPct = balance.burnedProjectedPct;
  const baselineProjectedPct = balance.burnedBaselineProjectedPct;
  const activityProjectedPct = balance.burnedActivityProjectedPct;
  const capPct = balance.maxEatPct ?? 0;

  const overCap = showCap && cap != null && eaten > cap;
  const withinCap = showCap && cap != null ? Math.min(eaten, cap) : eaten;
  const withinPct = pct(withinCap);
  const overWidthPct = overCap && cap != null ? eatenPct - capPct : 0;

  if (hasBurn && showCap && cap != null) {
    return (
      <div className="ebb-viz" role="img" aria-label={balanceAriaLabel(balance)}>
        <div className="ebb-viz-track ebb-viz-track-cap">
          <div className="ebb-viz-burn" style={{ width: `${burnPct}%` }} />
          {balance.usingProjectedBurn && baselineProjectedPct != null && (
            <div className="ebb-viz-burn-projected" style={{ width: `${baselineProjectedPct}%` }} />
          )}
          {balance.usingProjectedBurn && activityProjectedPct != null && baselineProjectedPct != null && (
            <div
              className="ebb-viz-burn-activity"
              style={{ left: `${baselineProjectedPct}%`, width: `${activityProjectedPct}%` }}
            />
          )}
          <div className="ebb-viz-cap-band" style={{ width: `${capPct}%` }} />
          <div className="ebb-viz-eaten-ok" style={{ width: `${withinPct}%` }} />
          {overCap && (
            <div
              className="ebb-viz-eaten-over"
              style={{ left: `${capPct}%`, width: `${overWidthPct}%` }}
            />
          )}
          <Marker pct={capPct} kind="cap" label={`${cap}`} sub="cap" align="center" />
          <Marker pct={burnPct} kind="burn" label={`${burn}`} sub="WHOOP now" align="center" />
          {burnProjectedPct != null && balance.caloriesBurnedProjected != null && balance.usingProjectedBurn && (
            <Marker
              pct={burnProjectedPct}
              kind="burn-projected"
              label={`~${balance.caloriesBurnedProjected}`}
              sub={balance.activityBurnKcal ? 'projected' : 'baseline'}
              align="center"
            />
          )}
          <Marker
            pct={eatenPct}
            kind={overCap ? 'eaten-over' : 'eaten'}
            label={`${eaten}`}
            sub="eaten"
            align="end"
          />
        </div>
        <div className="ebb-viz-scale">
          <span>0</span>
          <span>{Math.round(scale)} kcal</span>
        </div>
      </div>
    );
  }

  if (hasBurn) {
    const surplus = eaten > (burn ?? 0);
    return (
      <div className="ebb-viz" role="img" aria-label={balanceAriaLabel(balance)}>
        <div className="ebb-viz-track">
          <div className="ebb-viz-burn" style={{ width: `${burnPct}%` }} />
          {balance.usingProjectedBurn && baselineProjectedPct != null && (
            <div className="ebb-viz-burn-projected" style={{ width: `${baselineProjectedPct}%` }} />
          )}
          {balance.usingProjectedBurn && activityProjectedPct != null && baselineProjectedPct != null && (
            <div
              className="ebb-viz-burn-activity"
              style={{ left: `${baselineProjectedPct}%`, width: `${activityProjectedPct}%` }}
            />
          )}
          <div
            className={`ebb-viz-eaten-ok${surplus ? ' ebb-viz-eaten-surplus' : ''}`}
            style={{ width: `${eatenPct}%` }}
          />
          <Marker pct={burnPct} kind="burn" label={`${burn}`} sub="WHOOP" align="center" />
          {burnProjectedPct != null && balance.caloriesBurnedProjected != null && balance.usingProjectedBurn && (
            <Marker
              pct={burnProjectedPct}
              kind="burn-projected"
              label={`~${balance.caloriesBurnedProjected}`}
              sub="projected"
              align="center"
            />
          )}
          <Marker
            pct={eatenPct}
            kind={surplus ? 'eaten-over' : 'eaten'}
            label={`${eaten}`}
            sub="eaten"
            align="end"
          />
        </div>
        <div className="ebb-viz-scale">
          <span>0</span>
          <span>{Math.round(scale)} kcal</span>
        </div>
      </div>
    );
  }

  const targetPct = balance.targetPct;
  return (
    <div className="ebb-viz" role="img" aria-label={balanceAriaLabel(balance)}>
      <div className="ebb-viz-track">
        <div className="ebb-viz-eaten-ok" style={{ width: `${eatenPct}%` }} />
        <Marker
          pct={targetPct}
          kind="target"
          label={`${balance.caloriesTarget}`}
          sub="target"
          align="center"
        />
        <Marker pct={eatenPct} kind="eaten" label={`${eaten}`} sub="eaten" align="end" />
      </div>
      <div className="ebb-viz-scale">
        <span>0</span>
        <span>{Math.round(scale)} kcal</span>
      </div>
    </div>
  );
}

function Marker({
  pct,
  kind,
  label,
  sub,
  align,
}: {
  pct: number;
  kind: 'cap' | 'burn' | 'burn-projected' | 'burn-activity' | 'eaten' | 'eaten-over' | 'target';
  label: string;
  sub: string;
  align: 'start' | 'center' | 'end';
}) {
  const edge = pct >= 96 ? 'end' : pct <= 4 ? 'start' : align;
  return (
    <>
      <div
        className={`ebb-viz-pin ebb-viz-pin-${kind}`}
        style={{ left: `${pct}%` }}
        aria-hidden
      />
      <div className={`ebb-viz-tag ebb-viz-tag-${kind} ebb-viz-tag-${edge}`} style={{ left: `${pct}%` }}>
        <span className="ebb-viz-tag-val">{label}</span>
        <span className="ebb-viz-tag-sub">{sub}</span>
      </div>
    </>
  );
}

const ON_TRACK_TOLERANCE = 80;

function balanceAriaLabel(balance: EnergyBalance): string {
  const goal = balance.goal;
  const goalBit = goal
    ? ` Goal ${goal.kgRemaining} kg ${goal.direction} to ${goal.targetWeightKg} kg, ${goal.requiredEnergyDeltaKcal} kcal daily pace${
        goal.maxEatKcal != null ? `, fat-loss cap ${goal.maxEatKcal}` : ''
      }.`
    : '';

  if (balance.caloriesBurned == null) {
    return `Energy balance: ${balance.caloriesEaten} calories eaten of ${balance.caloriesTarget} target.${goalBit} ${balance.detail}`;
  }
  const net = balance.netKcal ?? 0;
  const dir = net < 0 ? 'deficit' : net > 0 ? 'surplus' : 'balanced';
  return `Energy balance: ${balance.caloriesEaten} eaten versus ${balance.caloriesBurned} WHOOP total, ${Math.abs(net)} calorie ${dir}.${goalBit} ${balance.detail}`;
}
