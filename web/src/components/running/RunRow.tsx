import type { RunningDashboardRun } from '../../lib/api';
import { formatStrain } from '../../lib/format';
import { parseLocalTimeFragment } from '../../lib/string-utils';
import { formatPace, capitalizeWords } from '../training/utils';
import { IconRun } from '../Icons';

export function RunRow({ run }: { run: RunningDashboardRun }) {
  const title = run.name?.trim() || capitalizeWords(run.sport);
  const time = formatTime(run.startTimeLocal);
  const primary = run.distanceKm != null && run.distanceKm > 0 ? `${run.distanceKm} km` : `${run.durationMin} min`;
  const sources: Array<'strava' | 'whoop'> = run.sources?.length
    ? run.sources
    : run.stravaId != null
      ? ['strava']
      : ['whoop'];
  const kind = run.activityKind ?? 'run';
  const stravaUrl = run.stravaId != null ? `https://www.strava.com/activities/${run.stravaId}` : null;
  const strainLabel = run.whoopStrain != null ? formatStrain(run.whoopStrain) : null;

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
              {stravaUrl != null ? (
                <a
                  href={stravaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="run-strava-view-link"
                >
                  View on Strava
                </a>
              ) : null}
              <div className="run-row-badges">
                <span className={`run-badge run-badge-${kind}`}>{kind === 'walk' ? 'Walk' : 'Run'}</span>
                {run.indoor && <span className="run-badge">Indoor</span>}
                {run.commute && <span className="run-badge">Commute</span>}
                {sources.includes('strava') && <span className="run-badge run-badge-strava">Strava</span>}
                {sources.includes('whoop') && <span className="run-badge run-badge-whoop">WHOOP</span>}
              </div>
            </div>
            <span className="run-row-primary">{primary}</span>
          </div>

          {(run.paceDeltaSecPerKm != null || run.hrDeltaBpm != null) && (
            <p className="run-row-compare">
              {run.paceDeltaSecPerKm != null && (
                <span className={run.paceDeltaSecPerKm < 0 ? 'run-compare-good' : 'run-compare-warn'}>
                  {run.paceDeltaSecPerKm < 0
                    ? `${Math.round(-run.paceDeltaSecPerKm)}s/km faster`
                    : `${Math.round(run.paceDeltaSecPerKm)}s/km slower`}
                  {' vs similar run'}
                </span>
              )}
              {run.paceDeltaSecPerKm != null && run.hrDeltaBpm != null && ' · '}
              {run.hrDeltaBpm != null && (
                <span className={run.hrDeltaBpm < 0 ? 'run-compare-good' : 'run-compare-warn'}>
                  {run.hrDeltaBpm > 0 ? '+' : ''}
                  {Math.round(run.hrDeltaBpm)} bpm HR
                </span>
              )}
            </p>
          )}

          <div className="run-row-stats">
            {run.avgPaceMinPerKm != null && (
              <RunStat label="Pace" value={formatPace(run.avgPaceMinPerKm)} highlight />
            )}
            <RunStat label="Time" value={`${run.durationMin} min`} />
            {run.avgHr != null && <RunStat label="Avg HR" value={`${Math.round(run.avgHr)}`} unit="bpm" />}
            {run.elevationM != null && run.elevationM > 0 && (
              <RunStat label="Elev" value={`${run.elevationM}`} unit="m" />
            )}
            {strainLabel != null && (
              <RunStat label="Strain" value={strainLabel} />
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
  if (!raw?.trim()) return '-';
  const fragment = parseLocalTimeFragment(raw.trim());
  if (fragment) return fragment;
  return raw.trim().slice(0, 5);
}
