import type { RunningPrs } from '../../lib/api';
import { Panel } from '../ui/Panel';
import { formatPace } from '../training/utils';
import { formatShortDate } from '../training/utils';

export function RunningPrsPanel({ prs, rangeLabel }: { prs: RunningPrs; rangeLabel: string }) {
  const showDuration =
    prs.longestDuration != null &&
    (prs.longestRun == null ||
      prs.longestDuration.durationMin > prs.longestRun.durationMin ||
      prs.longestRun.distanceKm <= 0);

  const hasAny = prs.bestPace != null || prs.longestRun != null || showDuration;
  if (!hasAny) {
    return (
      <Panel title="Personal records" className="run-bento-prs">
        <p className="run-prs-empty">No PRs yet — runs with distance or pace will show here.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Personal records" className="run-bento-prs">
      <p className="run-prs-range">{rangeLabel}</p>
      <div className="run-prs">
        {prs.bestPace && (
          <PrCard
            kind="pace"
            label="Best pace"
            hint={prs.bestPace.qualifies5k ? '5k or longer' : 'Best in range'}
            title={prs.bestPace.name}
            value={prs.bestPace.paceMinPerKm != null ? formatPace(prs.bestPace.paceMinPerKm) : '—'}
            sub={`${prs.bestPace.distanceKm} km · ${prs.bestPace.durationMin} min · ${formatShortDate(prs.bestPace.date)}`}
          />
        )}
        {prs.longestRun && prs.longestRun.distanceKm > 0 && (
          <PrCard
            kind="distance"
            label="Longest run"
            title={prs.longestRun.name}
            value={`${prs.longestRun.distanceKm} km`}
            sub={
              prs.longestRun.paceMinPerKm != null
                ? `${formatPace(prs.longestRun.paceMinPerKm)} · ${prs.longestRun.durationMin} min · ${formatShortDate(prs.longestRun.date)}`
                : `${prs.longestRun.durationMin} min · ${formatShortDate(prs.longestRun.date)}`
            }
          />
        )}
        {showDuration && prs.longestDuration && (
          <PrCard
            kind="duration"
            label="Longest session"
            title={prs.longestDuration.name}
            value={`${prs.longestDuration.durationMin} min`}
            sub={formatShortDate(prs.longestDuration.date)}
          />
        )}
      </div>
    </Panel>
  );
}

function PrCard({
  kind,
  label,
  hint,
  title,
  value,
  sub,
}: {
  kind: 'pace' | 'distance' | 'duration';
  label: string;
  hint?: string;
  title: string;
  value: string;
  sub: string;
}) {
  return (
    <div className={`run-pr-card run-pr-card-${kind}`}>
      <div className="run-pr-head">
        <span className="run-pr-label">{label}</span>
        {hint && <span className="run-pr-hint">{hint}</span>}
      </div>
      <span className="run-pr-value">{value}</span>
      <strong className="run-pr-title">{title}</strong>
      <span className="run-pr-sub">{sub}</span>
    </div>
  );
}
