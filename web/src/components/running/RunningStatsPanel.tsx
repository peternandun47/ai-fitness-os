import type { RunningDashboardResponse, StravaRunTotals } from '../../lib/api';
import { Panel } from '../ui/Panel';
import { formatPace } from '../training/utils';
import { aggregateRunOnlyStats, formatDuration } from './running-stats-utils';

export function RunningStatsPanel({
  runs,
  rangeDays,
  stravaTotals,
}: {
  runs: RunningDashboardResponse['runs'];
  rangeDays: number;
  stravaTotals: RunningDashboardResponse['stravaTotals'];
}) {
  const stats = aggregateRunOnlyStats(runs);

  return (
    <Panel title="Run stats" className="run-bento-stats">
      <div className="run-stat-tiles">
        <StatTile variant="distance" label="Distance" value={`${stats.distanceKm} km`} />
        <StatTile variant="runs" label="Runs" value={String(stats.runs)} />
        <StatTile variant="time" label="Time" value={formatDuration(stats.movingMin)} />
        <StatTile
          variant="pace"
          label="Avg pace"
          value={stats.avgPaceMinPerKm != null ? formatPace(stats.avgPaceMinPerKm) : '-'}
        />
      </div>
      <p className="run-stats-caption">Last {rangeDays} days · runs only</p>

      {stravaTotals && (
        <details className="run-stats-strava-fold">
          <summary>Strava totals</summary>
          <div className="run-stats-strava-rows">
            <StravaRow label="4 weeks" totals={stravaTotals.recent4w} />
            <StravaRow label="YTD" totals={stravaTotals.ytd} />
            <StravaRow label="All time" totals={stravaTotals.allTime} />
          </div>
        </details>
      )}
    </Panel>
  );
}

function StatTile({
  variant,
  label,
  value,
}: {
  variant: 'distance' | 'runs' | 'time' | 'pace';
  label: string;
  value: string;
}) {
  return (
    <article className={`run-stat-tile run-stat-tile-${variant}`}>
      <span className="run-stat-tile-label">{label}</span>
      <span className="run-stat-tile-value">{value}</span>
    </article>
  );
}

function StravaRow({ label, totals }: { label: string; totals: StravaRunTotals }) {
  return (
    <div className="run-stat-row run-stat-row-strava">
      <span className="run-stat-row-label">{label}</span>
      <span className="run-stat-row-value">
        {totals.distanceKm} km · {totals.count} runs · {formatDuration(totals.movingMin)}
      </span>
    </div>
  );
}
