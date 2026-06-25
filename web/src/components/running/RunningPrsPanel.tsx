import type { RunningPrs } from '../../lib/api';
import { Panel } from '../ui/Panel';
import { formatPace, formatShortDate } from '../training/utils';

export function RunningPrsPanel({ prs }: { prs: RunningPrs }) {
  const hasAny = prs.bestPace != null || (prs.longestRun != null && prs.longestRun.distanceKm > 0);

  if (!hasAny) {
    return (
      <Panel title="Personal records" className="run-bento-prs">
        <p className="run-prs-empty">No PRs in the last 180 days.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Personal records" className="run-bento-prs">
      <p className="run-prs-range">Last 180 days</p>
      <div className="run-pr-tiles">
        {prs.bestPace && (
          <PrTile
            variant="pace"
            label="Best pace"
            value={prs.bestPace.paceMinPerKm != null ? formatPace(prs.bestPace.paceMinPerKm) : '-'}
            meta={`${prs.bestPace.distanceKm} km · ${formatShortDate(prs.bestPace.date)}`}
          />
        )}
        {prs.longestRun && prs.longestRun.distanceKm > 0 && (
          <PrTile
            variant="distance"
            label="Longest run"
            value={`${prs.longestRun.distanceKm} km`}
            meta={
              prs.longestRun.paceMinPerKm != null
                ? `${formatPace(prs.longestRun.paceMinPerKm)} · ${formatShortDate(prs.longestRun.date)}`
                : formatShortDate(prs.longestRun.date)
            }
          />
        )}
      </div>
    </Panel>
  );
}

function PrTile({
  variant,
  label,
  value,
  meta,
}: {
  variant: 'pace' | 'distance';
  label: string;
  value: string;
  meta: string;
}) {
  return (
    <article className={`run-pr-tile run-pr-tile-${variant}`}>
      <span className="run-pr-tile-label">{label}</span>
      <span className="run-pr-tile-value">{value}</span>
      <span className="run-pr-tile-meta">{meta}</span>
    </article>
  );
}
