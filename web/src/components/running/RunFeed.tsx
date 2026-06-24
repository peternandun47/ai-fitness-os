import type { RunningDashboardResponse } from '../../lib/api';
import { formatDayLabel } from '../training/utils';
import { RunRow } from './RunRow';

type Run = RunningDashboardResponse['runs'][number];

export function RunFeed({ runs }: { runs: Run[] }) {
  const groups = groupRunsByDate(runs);

  return (
    <div className="run-feed">
      {groups.map(([date, dayRuns]) => (
        <section key={date} className="run-feed-day">
          <header className="run-feed-day-head">
            <h3 className="run-feed-day-label">{formatDayLabel(date)}</h3>
            <span className="run-feed-day-meta">
              {dayRuns.length} run{dayRuns.length === 1 ? '' : 's'}
              {dayDistance(dayRuns) > 0 && <> · {dayDistance(dayRuns)} km</>}
            </span>
          </header>
          <ul className="run-feed-list">
            {dayRuns.map((run, i) => (
              <RunRow
                key={`${run.date}-${run.startTimeLocal ?? i}-${run.stravaId ?? run.sources?.join('-') ?? 'run'}`}
                run={run}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function groupRunsByDate(runs: Run[]): Array<[string, Run[]]> {
  const map = new Map<string, Run[]>();
  for (const run of runs) {
    const list = map.get(run.date) ?? [];
    list.push(run);
    map.set(run.date, list);
  }
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
}

function dayDistance(runs: Run[]): number {
  const km = runs.reduce((s, r) => s + (r.distanceKm ?? 0), 0);
  return Math.round(km * 10) / 10;
}
