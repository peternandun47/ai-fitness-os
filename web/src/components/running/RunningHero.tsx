import type { RunningDashboardResponse } from '../../lib/api';
import { MacroBar } from '../MacroBar';
import { formatPace } from '../training/utils';

function deltaTone(delta: number, invert = false): 'up' | 'down' | 'flat' {
  if (Math.abs(delta) < 0.05) return 'flat';
  const positive = delta > 0;
  if (invert) return positive ? 'down' : 'up';
  return positive ? 'up' : 'down';
}

function formatDeltaKm(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta} km`;
}

function formatDeltaMin(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta} min`;
}

function formatPaceDelta(sec: number | null): string | null {
  if (sec == null || Math.abs(sec) < 3) return null;
  if (sec < 0) return `${Math.round(-sec)}s/km faster`;
  return `${Math.round(sec)}s/km slower`;
}

export function RunningHero({ data }: { data: RunningDashboardResponse }) {
  const { thisWeek, lastWeek, weekOverWeek, weeklyTarget, progressInsight } = data;
  const movingLabel =
    thisWeek.movingMin >= 60
      ? `${Math.floor(thisWeek.movingMin / 60)}h ${thisWeek.movingMin % 60}m`
      : `${thisWeek.movingMin} min`;

  return (
    <section className="run-hero" aria-label="Running summary">
      <div className="run-hero-ambient" aria-hidden />
      <div className="run-hero-glow" aria-hidden />

      <div className="run-hero-inner">
        <div className="run-hero-top">
          <div className="run-hero-copy">
            <p className="run-hero-eyebrow">This week</p>
            <h2 className="run-hero-distance">
              {thisWeek.distanceKm > 0 ? (
                <>
                  {thisWeek.distanceKm}
                  <span className="run-hero-unit">km</span>
                </>
              ) : (
                <span className="run-hero-empty">No runs yet</span>
              )}
            </h2>
            <p className="run-hero-meta">
              {thisWeek.runs > 0 ? (
                <>
                  <span>{thisWeek.runs} run{thisWeek.runs === 1 ? '' : 's'}</span>
                  <span className="run-hero-dot" aria-hidden />
                  <span>{movingLabel}</span>
                </>
              ) : (
                'Lace up — your week starts here'
              )}
            </p>
            {progressInsight && <p className="run-hero-insight">{progressInsight}</p>}
          </div>
        </div>

        <div className="run-wow-grid">
          <WowCell
            label="Distance"
            value={thisWeek.distanceKm > 0 ? `${thisWeek.distanceKm} km` : '—'}
            delta={
              lastWeek.distanceKm > 0 || weekOverWeek.distanceKmDelta !== 0
                ? formatDeltaKm(weekOverWeek.distanceKmDelta)
                : null
            }
            tone={deltaTone(weekOverWeek.distanceKmDelta)}
            sub={lastWeek.distanceKm > 0 ? `last wk ${lastWeek.distanceKm} km` : undefined}
          />
          <WowCell
            label="Runs"
            value={String(thisWeek.runs)}
            delta={weekOverWeek.runsDelta !== 0 ? `${weekOverWeek.runsDelta > 0 ? '+' : ''}${weekOverWeek.runsDelta}` : null}
            tone={deltaTone(weekOverWeek.runsDelta)}
            sub={lastWeek.runs > 0 ? `last wk ${lastWeek.runs}` : undefined}
          />
          <WowCell
            label="Minutes"
            value={thisWeek.movingMin > 0 ? `${thisWeek.movingMin}` : '—'}
            unit={thisWeek.movingMin > 0 ? 'min' : undefined}
            delta={weekOverWeek.movingMinDelta !== 0 ? formatDeltaMin(weekOverWeek.movingMinDelta) : null}
            tone={deltaTone(weekOverWeek.movingMinDelta)}
            sub={lastWeek.movingMin > 0 ? `last wk ${lastWeek.movingMin} min` : undefined}
          />
          <WowCell
            label="Avg pace"
            value={thisWeek.avgPaceMinPerKm != null ? formatPace(thisWeek.avgPaceMinPerKm).replace('/km', '') : '—'}
            unit={thisWeek.avgPaceMinPerKm != null ? '/km' : undefined}
            delta={formatPaceDelta(weekOverWeek.avgPaceDeltaSec)}
            tone={deltaTone(weekOverWeek.avgPaceDeltaSec ?? 0, true)}
            sub={
              lastWeek.avgPaceMinPerKm != null
                ? `last wk ${formatPace(lastWeek.avgPaceMinPerKm)}`
                : undefined
            }
          />
        </div>

        <div className="run-hero-targets">
          <MacroBar
            label="Cardio minutes this week"
            current={thisWeek.movingMin}
            target={weeklyTarget.minutesGoal}
            unit=" min"
            color="var(--metric-cardio)"
            remaining={weeklyTarget.minutesRemaining}
            status={
              weeklyTarget.minutesRemaining <= 0 && thisWeek.movingMin > 0 ? 'win' : 'neutral'
            }
            statusLabel={
              weeklyTarget.minutesRemaining <= 0 && thisWeek.movingMin > 0 ? 'Goal met' : undefined
            }
          />
          <MacroBar
            label="Distance this week"
            current={thisWeek.distanceKm}
            target={weeklyTarget.distanceKmGoal}
            unit=" km"
            color="var(--metric-strain)"
            remaining={weeklyTarget.distanceKmRemaining}
          />
        </div>
      </div>
    </section>
  );
}

function WowCell({
  label,
  value,
  unit,
  delta,
  tone,
  sub,
}: {
  label: string;
  value: string;
  unit?: string;
  delta: string | null;
  tone: 'up' | 'down' | 'flat';
  sub?: string;
}) {
  return (
    <div className="run-wow-cell">
      <span className="run-wow-label">{label}</span>
      <span className="run-wow-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {delta && <span className={`run-wow-delta run-wow-delta-${tone}`}>{delta}</span>}
      {sub && <span className="run-wow-sub">{sub}</span>}
    </div>
  );
}
