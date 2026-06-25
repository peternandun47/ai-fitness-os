import type { ReactNode } from 'react';
import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { isWhoopStaleCycleNote } from './ActivityBurnBar';

function vizTooltipText(balance: EnergyBalance, hasBurn: boolean, showCap: boolean): string {
  if (showCap && hasBurn) {
    if (balance.hasBurnProjection) {
      return 'Burn vs intake: amber is WHOOP so far, purple is projected NEAT+TEF, blue is food logged. Green marks your eat target; scale runs to tonight’s burn goal.';
    }
    return 'Burn vs intake: compares WHOOP burn and calories eaten. Green zone is your daily eat target.';
  }
  if (hasBurn) {
    return 'Energy balance: WHOOP burn (amber) and calories eaten (blue) on the same scale.';
  }
  return 'Intake progress: how much of today’s calorie target you’ve eaten so far.';
}

export function EnergyBalanceBar({
  balance,
  burn,
}: {
  balance: EnergyBalance;
  burn?: CalorieBurnSummary;
}) {
  const hasBurn = balance.caloriesBurned != null && balance.burnedPct != null;
  const bandClass = balance.band ?? 'pending';
  const goal = balance.goal;
  const showCap = goal?.direction === 'lose' && goal.maxEatKcal != null;
  const staleCycleNote = isWhoopStaleCycleNote(burn?.note) ? burn!.note : null;

  return (
    <div
      className={`ebb ebb-tone-${balance.tone} ebb-band-${bandClass}${balance.lowBurnDay ? ' ebb-low-burn' : ''}`}
    >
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

      {staleCycleNote && (
        <p className="ebb-low-burn-note ebb-projection-note">{staleCycleNote}</p>
      )}

      {balance.lowBurnDay && goal && !balance.usingProjectedBurn && !staleCycleNote && (
        <p className="ebb-low-burn-note">
          Low-burn day so far: {balance.caloriesBurned} kcal WHOOP vs {goal.burnTargetKcal.toLocaleString()} kcal burn
          target ({balance.caloriesTarget.toLocaleString()} eat + {goal.requiredEnergyDeltaKcal} deficit).
        </p>
      )}

      <EnergyBalanceViz balance={balance} hasBurn={hasBurn} showCap={Boolean(showCap)} />
      <EnergyBalanceLegend balance={balance} hasBurn={hasBurn} showCap={Boolean(showCap)} />
    </div>
  );
}

function EnergyBalanceLegend({
  balance,
  hasBurn,
  showCap,
}: {
  balance: EnergyBalance;
  hasBurn: boolean;
  showCap: boolean;
}) {
  const showProjection = balance.hasBurnProjection;

  return (
    <div className="ebb-legend">
      {hasBurn && (
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-burned" /> WHOOP now
        </span>
      )}
      {showProjection && balance.baselineBurnExtrapolatedKcal != null && (
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-baseline" /> Baseline
        </span>
      )}
      {showProjection && balance.baselineBurnProjectedKcal != null && (
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-neat-tef" /> NEAT+TEF
        </span>
      )}
      {showProjection && balance.caloriesBurnedProjected != null && (
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-projected" /> Projected tonight
        </span>
      )}
      <span className="ebb-legend-item">
        <span className="ebb-swatch ebb-swatch-eaten" /> Eaten
      </span>
      {showCap && (
        <span className="ebb-legend-item">
          <span className="ebb-swatch ebb-swatch-cap" /> Eat target
        </span>
      )}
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
  const baselineExtrapolatedPct = balance.burnedBaselineExtrapolatedPct;
  const baselineProjectedPct = balance.burnedBaselineProjectedPct;
  const activityProjectedPct = balance.burnedActivityProjectedPct;
  const capPct = balance.maxEatPct ?? 0;

  const showProjection = balance.hasBurnProjection;

  const baselineRestExtPct =
    showProjection && baselineExtrapolatedPct != null
      ? Math.max(0, baselineExtrapolatedPct - burnPct)
      : null;
  const neatTefBumpPct =
    showProjection &&
    baselineExtrapolatedPct != null &&
    baselineProjectedPct != null
      ? Math.max(0, baselineProjectedPct - baselineExtrapolatedPct)
      : null;

  const overCap = showCap && cap != null && eaten > cap;
  const withinCap = showCap && cap != null ? Math.min(eaten, cap) : eaten;
  const withinPct = pct(withinCap);
  const overWidthPct = overCap && cap != null ? eatenPct - capPct : 0;

  const burnLayers = (
    <>
      {showProjection && baselineProjectedPct != null && (
        <div className="ebb-viz-baseline-full" style={{ width: `${baselineProjectedPct}%` }} />
      )}
      <div className="ebb-viz-burn" style={{ width: `${burnPct}%` }} />
      {baselineRestExtPct != null && baselineRestExtPct > 0 && (
        <div
          className="ebb-viz-baseline-rest"
          style={{ left: `${burnPct}%`, width: `${baselineRestExtPct}%` }}
        />
      )}
      {neatTefBumpPct != null && neatTefBumpPct > 0 && baselineExtrapolatedPct != null && (
        <div
          className="ebb-viz-baseline-neat-tef"
          style={{ left: `${baselineExtrapolatedPct}%`, width: `${neatTefBumpPct}%` }}
        />
      )}
      {showProjection &&
        activityProjectedPct != null &&
        baselineProjectedPct != null &&
        activityProjectedPct > 0 && (
          <div
            className="ebb-viz-burn-activity"
            style={{ left: `${baselineProjectedPct}%`, width: `${activityProjectedPct}%` }}
          />
        )}
      {baselineExtrapolatedPct != null && (
        <div
          className="ebb-viz-baseline-divider"
          style={{ left: `${baselineExtrapolatedPct}%` }}
          aria-hidden
        />
      )}
    </>
  );

  if (hasBurn && showCap && cap != null) {
    const placedMarkers = buildBurnMarkers(
      balance,
      burnPct,
      eatenPct,
      overCap,
      cap,
      capPct,
      burn,
      eaten,
      true
    );
    const maxBelowRow = placedMarkers
      .filter((m) => m.placement === 'below')
      .reduce((max, m) => Math.max(max, m.row), 0);
    const rowClass = vizMarkersClass(placedMarkers, maxBelowRow);

    return (
      <div className={`ebb-viz${rowClass}`}>
        <EnergyBalanceTrack
          balance={balance}
          trackClassName="ebb-viz-track-cap"
          tooltip={vizTooltipText(balance, true, true)}
          scale={scale}
          markers={placedMarkers}
        >
          {burnLayers}
          <div className="ebb-viz-cap-band" style={{ width: `${capPct}%` }} />
          <div className="ebb-viz-eaten-ok" style={{ width: `${withinPct}%` }} />
          {overCap && (
            <div
              className="ebb-viz-eaten-over"
              style={{ left: `${capPct}%`, width: `${overWidthPct}%` }}
            />
          )}
        </EnergyBalanceTrack>
      </div>
    );
  }

  if (hasBurn) {
    const surplus = eaten > (burn ?? 0);
    const placedMarkers = layoutMarkers(
      [
        {
          pct: burnPct,
          kind: 'burn',
          label: `${burn}`,
          sub: 'WHOOP',
          priority: 1,
        },
        ...projectionMarkerSpecs(balance),
        {
          pct: eatenPct,
          kind: surplus ? 'eaten-over' : 'eaten',
          label: `${eaten}`,
          sub: 'eaten',
          priority: 5,
        },
      ]
    );
    const maxBelowRow = placedMarkers
      .filter((m) => m.placement === 'below')
      .reduce((max, m) => Math.max(max, m.row), 0);
    const rowClass = vizMarkersClass(placedMarkers, maxBelowRow);

    return (
      <div className={`ebb-viz${rowClass}`}>
        <EnergyBalanceTrack
          balance={balance}
          tooltip={vizTooltipText(balance, true, false)}
          scale={scale}
          markers={placedMarkers}
        >
          {burnLayers}
          <div
            className={`ebb-viz-eaten-ok${surplus ? ' ebb-viz-eaten-surplus' : ''}`}
            style={{ width: `${eatenPct}%` }}
          />
        </EnergyBalanceTrack>
      </div>
    );
  }

  const targetPct = balance.targetPct;
  const placedMarkers = layoutMarkers([
    {
      pct: targetPct,
      kind: 'target',
      label: `${balance.caloriesTarget}`,
      sub: 'target',
      priority: 1,
    },
    {
      pct: eatenPct,
      kind: 'eaten',
      label: `${eaten}`,
      sub: 'eaten',
      priority: 2,
    },
  ]);
  const maxBelowRow = placedMarkers
    .filter((m) => m.placement === 'below')
    .reduce((max, m) => Math.max(max, m.row), 0);
  const rowClass = vizMarkersClass(placedMarkers, maxBelowRow);

  return (
    <div className={`ebb-viz${rowClass}`}>
      <EnergyBalanceTrack
        balance={balance}
        tooltip={vizTooltipText(balance, false, false)}
        scale={scale}
        markers={placedMarkers}
      >
        <div className="ebb-viz-eaten-ok" style={{ width: `${eatenPct}%` }} />
      </EnergyBalanceTrack>
    </div>
  );
}

function EnergyBalanceTrack({
  balance,
  trackClassName = '',
  tooltip,
  scale,
  markers,
  children,
}: {
  balance: EnergyBalance;
  trackClassName?: string;
  tooltip: string;
  scale: number;
  markers: PlacedMarker[];
  children: ReactNode;
}) {
  return (
    <div
      className={`ebb-viz-track ebb-viz-track-interactive ${trackClassName}`.trim()}
      tabIndex={0}
      role="img"
      aria-label={balanceAriaLabel(balance)}
    >
      {children}
      <VizScale max={scale} />
      {markers.map((m) => (
        <Marker key={`${m.kind}-${m.pct}-${m.label}`} {...m} />
      ))}
      <span className="ebb-viz-tip">{tooltip}</span>
    </div>
  );
}

function VizScale({ max }: { max: number }) {
  return (
    <div className="ebb-viz-scale" aria-hidden>
      <span className="ebb-viz-scale-min">0</span>
      <span className="ebb-viz-scale-max">{Math.round(max).toLocaleString()} kcal</span>
    </div>
  );
}

function Marker({
  pct,
  kind,
  label,
  sub,
  align,
  placement = 'below',
  row = 0,
}: {
  pct: number;
  kind: MarkerKind;
  label: string;
  sub: string;
  align: 'start' | 'center' | 'end';
  placement?: 'above' | 'below';
  row?: number;
}) {
  const rowClass = placement === 'below' ? ` ebb-viz-tag-row-${row}` : '';

  return (
    <>
      <div
        className={`ebb-viz-pin ebb-viz-pin-${kind}`}
        style={{ left: `${pct}%` }}
        aria-hidden
      />
      <div
        className={`ebb-viz-tag ebb-viz-tag-${kind} ebb-viz-tag-${placement} ebb-viz-tag-${align}${rowClass}`}
        style={{ left: `${pct}%` }}
      >
        <span className="ebb-viz-tag-val">{label}</span>
        <span className="ebb-viz-tag-sub">{sub}</span>
      </div>
    </>
  );
}

const MARKER_LABEL_WIDTH_PCT = 13;
/** Center-to-center distance below which markers flip above/below. */
const MARKER_CLOSE_PCT = 5;
const MAX_BELOW_ROWS = 4;

type MarkerKind =
  | 'cap'
  | 'burn'
  | 'baseline-extrapolated'
  | 'baseline-projected'
  | 'burn-projected'
  | 'burn-activity'
  | 'eaten'
  | 'eaten-over'
  | 'target';

type MarkerSpec = {
  pct: number;
  kind: MarkerKind;
  label: string;
  sub: string;
  priority: number;
};

type PlacedMarker = MarkerSpec & {
  placement: 'above' | 'below';
  row: number;
  align: 'start' | 'center' | 'end';
};

function vizMarkersClass(markers: PlacedMarker[], maxBelowRow: number): string {
  const parts: string[] = [];
  if (markers.some((m) => m.placement === 'above')) parts.push('ebb-viz-has-above');
  if (maxBelowRow > 0) parts.push(`ebb-viz-tag-rows-${maxBelowRow + 1}`);
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
}

function edgeAlign(pct: number, preferred: 'start' | 'center' | 'end'): 'start' | 'center' | 'end' {
  if (pct >= 96) return 'end';
  if (pct <= 4) return 'start';
  return preferred;
}

function markersOverlap(pctA: number, pctB: number): boolean {
  return Math.abs(pctA - pctB) < MARKER_LABEL_WIDTH_PCT;
}

function layoutMarkers(markers: MarkerSpec[]): PlacedMarker[] {
  const placements: Array<'above' | 'below'> = new Array(markers.length).fill('below');
  const rowByIndex = new Array(markers.length).fill(0);

  const byPct = markers
    .map((m, i) => ({ ...m, i }))
    .sort((a, b) => a.pct - b.pct || a.priority - b.priority);

  type Placed = { i: number; pct: number; placement: 'above' | 'below'; row: number };
  const placed: Placed[] = [];

  const clashes = (pct: number, placement: 'above' | 'below', row: number) =>
    placed.some(
      (p) =>
        p.placement === placement &&
        (placement === 'above' || p.row === row) &&
        markersOverlap(pct, p.pct)
    );

  for (const { pct, i } of byPct) {
    let chosen: { placement: 'above' | 'below'; row: number } | null = null;

    for (let row = 0; row < MAX_BELOW_ROWS; row++) {
      if (!clashes(pct, 'below', row)) {
        chosen = { placement: 'below', row };
        break;
      }
    }

    if (!chosen && !clashes(pct, 'above', 0)) {
      chosen = { placement: 'above', row: 0 };
    }

    if (!chosen) {
      chosen = { placement: 'below', row: MAX_BELOW_ROWS - 1 };
    }

    placements[i] = chosen.placement;
    rowByIndex[i] = chosen.row;
    placed.push({ i, pct, placement: chosen.placement, row: chosen.row });
  }

  // Very close markers: alternate above vs below so pins don't stack labels.
  for (let ai = 0; ai < placed.length; ai++) {
    for (let bi = ai + 1; bi < placed.length; bi++) {
      const a = placed[ai];
      const b = placed[bi];
      if (Math.abs(a.pct - b.pct) >= MARKER_CLOSE_PCT) continue;
      if (a.placement === b.placement) {
        placements[b.i] = a.placement === 'below' ? 'above' : 'below';
        rowByIndex[b.i] = 0;
        b.placement = placements[b.i];
        b.row = 0;
      }
    }
  }

  return markers.map((m, i) => {
    const placement = placements[i];
    const row = placement === 'below' ? rowByIndex[i] : 0;
    const neighbors = markers.filter(
      (other, oi) =>
        oi !== i &&
        placements[oi] === placement &&
        (placement === 'below' ? rowByIndex[oi] === row : true)
    );
    const closeLeft = neighbors.some(
      (n) => n.pct < m.pct && markersOverlap(n.pct, m.pct)
    );
    const closeRight = neighbors.some(
      (n) => n.pct > m.pct && markersOverlap(n.pct, m.pct)
    );

    let align: 'start' | 'center' | 'end' = edgeAlign(m.pct, 'center');
    if (closeLeft && !closeRight) align = edgeAlign(m.pct, 'end');
    else if (closeRight && !closeLeft) align = edgeAlign(m.pct, 'start');
    else if (closeLeft && closeRight) align = edgeAlign(m.pct, row % 2 === 0 ? 'start' : 'end');

    return { ...m, placement, row, align };
  });
}

function buildBurnMarkers(
  balance: EnergyBalance,
  burnPct: number,
  eatenPct: number,
  overCap: boolean,
  cap: number | null,
  capPct: number,
  burn: number | null,
  eaten: number,
  showCap: boolean
): PlacedMarker[] {
  const markers: MarkerSpec[] = [];

  if (showCap && cap != null) {
    markers.push({ pct: capPct, kind: 'cap', label: `${cap}`, sub: 'eat target', priority: 1 });
  }

  if (burn != null) {
    markers.push({
      pct: burnPct,
      kind: 'burn',
      label: `${burn}`,
      sub: showCap ? 'WHOOP now' : 'WHOOP',
      priority: 2,
    });
  }

  markers.push(...projectionMarkerSpecs(balance));

  markers.push({
    pct: eatenPct,
    kind: overCap ? 'eaten-over' : 'eaten',
    label: `${eaten}`,
    sub: 'eaten',
    priority: 6,
  });

  return layoutMarkers(markers);
}

function projectionMarkerSpecs(balance: EnergyBalance): MarkerSpec[] {
  if (!balance.hasBurnProjection) return [];

  const specs: MarkerSpec[] = [];
  const extrapolatedPct = balance.burnedBaselineExtrapolatedPct;
  const extrapolatedKcal = balance.baselineBurnExtrapolatedKcal;
  const neatTefPct = balance.burnedBaselineProjectedPct;
  const neatTefKcal = balance.baselineBurnProjectedKcal;
  const totalPct = balance.burnedProjectedPct;
  const totalKcal = balance.caloriesBurnedProjected;
  const activityKcal = balance.activityBurnKcal;

  if (extrapolatedPct != null && extrapolatedKcal != null) {
    specs.push({
      pct: extrapolatedPct,
      kind: 'baseline-extrapolated',
      label: `~${extrapolatedKcal}`,
      sub: 'baseline',
      priority: 3,
    });
  }

  if (
    neatTefPct != null &&
    neatTefKcal != null &&
    (extrapolatedPct == null || neatTefPct !== extrapolatedPct)
  ) {
    specs.push({
      pct: neatTefPct,
      kind: 'baseline-projected',
      label: `~${neatTefKcal}`,
      sub: 'NEAT+TEF',
      priority: 4,
    });
  }

  if (
    activityKcal != null &&
    activityKcal > 0 &&
    totalPct != null &&
    totalKcal != null &&
    totalPct !== neatTefPct
  ) {
    specs.push({
      pct: totalPct,
      kind: 'burn-projected',
      label: `~${totalKcal}`,
      sub: 'projected',
      priority: 5,
    });
  } else if (extrapolatedPct == null && neatTefPct == null && totalPct != null && totalKcal != null) {
    specs.push({
      pct: totalPct,
      kind: 'burn-projected',
      label: `~${totalKcal}`,
      sub: 'NEAT+TEF',
      priority: 4,
    });
  }

  return specs;
}

function balanceAriaLabel(balance: EnergyBalance): string {
  const goal = balance.goal;
  const goalBit = goal
    ? ` Goal ${goal.kgRemaining} kg ${goal.direction} to ${goal.targetWeightKg} kg, ${goal.requiredEnergyDeltaKcal} kcal daily pace${
        goal.maxEatKcal != null ? `, eat target ${goal.maxEatKcal}` : ''
      }.`
    : '';

  if (balance.caloriesBurned == null) {
    return `Energy balance: ${balance.caloriesEaten} calories eaten of ${balance.caloriesTarget} target.${goalBit} ${balance.detail}`;
  }
  const net = balance.netKcal ?? 0;
  const dir = net < 0 ? 'deficit' : net > 0 ? 'surplus' : 'balanced';
  return `Energy balance: ${balance.caloriesEaten} eaten versus ${balance.caloriesBurned} WHOOP total, ${Math.abs(net)} calorie ${dir}.${goalBit} ${balance.detail}`;
}
