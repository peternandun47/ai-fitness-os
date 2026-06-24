import type { RunningDashboardResponse } from '../../lib/api';
import { parseLocalTimeFragment } from '../../lib/string-utils';
import { formatPace, capitalizeWords } from '../training/utils';
import { IconRun } from '../Icons';

type Run = RunningDashboardResponse['runs'][number];

export function RunRow({ run }: { run: Run }) {
  const title = run.name?.trim() || capitalizeWords(run.sport);
  const time = formatTime(run.startTimeLocal);
  const primary = run.distanceKm != null && run.distanceKm > 0 ? `${run.distanceKm} km` : `${run.durationMin} min`;

  return (
    <li className="run-row">
      <article className={`run-row-card${run.indoor ? ' run-row-card-indoor' : ''}`}>
        <div className="run-row-leading">
          <div className="run-row-icon" aria-hidden>
            <IconRun />
          </div>
          <time className="run-row-time" dateTime={run.startTimeLocal ?? undefined}>
            {time}
          </time>
        </div>

        <div className="run-row-body">
          <div className="run-row-head">
            <div className="run-row-title-wrap">
              <strong className="run-row-title">{title}</strong>
              <div className="run-row-badges">
                {run.indoor && <span className="run-badge">Indoor</span>}
                {run.commute && <span className="run-badge">Commute</span>}
                <span className="run-badge run-badge-strava">Strava</span>
              </div>
            </div>
            <span className="run-row-primary">{primary}</span>
          </div>

          <div className="run-row-stats">
            {run.avgPaceMinPerKm != null && (
              <RunStat label="Pace" value={formatPace(run.avgPaceMinPerKm)} highlight />
            )}
            <RunStat label="Time" value={`${run.durationMin} min`} />
            {run.avgHr != null && <RunStat label="Avg HR" value={`${Math.round(run.avgHr)}`} unit="bpm" />}
            {run.elevationM != null && run.elevationM > 0 && (
              <RunStat label="Elev" value={`${run.elevationM}`} unit="m" />
            )}
            {run.relativeEffort != null && (
              <RunStat label="Effort" value={`${Math.round(run.relativeEffort)}`} />
            )}
            {run.calories != null && (
              <RunStat label="Cal" value={`${Math.round(run.calories)}`} unit="kcal" />
            )}
          </div>
        </div>
      </article>
    </li>
  );
}

function RunStat({
  label,
  value,
  unit,
  highlight,
}: {
  label: string;
  value: string;
  unit?: string;
  highlight?: boolean;
}) {
  return (
    <div className={`run-stat${highlight ? ' run-stat-highlight' : ''}`}>
      <span className="run-stat-label">{label}</span>
      <span className="run-stat-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
    </div>
  );
}

function formatTime(raw: string | null | undefined): string {
  if (!raw?.trim()) return '—';
  const fragment = parseLocalTimeFragment(raw.trim());
  if (fragment) return fragment;
  return raw.trim().slice(0, 5);
}
