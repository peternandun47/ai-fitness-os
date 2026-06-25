import type { RunningDashboardResponse, RunningModalityStats, RunningWeekOverWeek } from '../../lib/api';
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
  const { lastWeekModalities, weekOverWeekRun, weekOverWeekWalk, weeklyTarget } = data;
  const run = data.thisWeekModalities.run;
  const walk = data.thisWeekModalities.walk;

  return (
    <section className="run-hero" aria-label="Running and walking summary">
      <div className="run-hero-ambient" aria-hidden />
      <div className="run-hero-glow" aria-hidden />

      <div className="run-hero-inner">
        <div className="run-wow-bands">
          <ModalityWowBand
            kind="run"
            stats={run}
            lastStats={lastWeekModalities.run}
            wow={weekOverWeekRun}
          />
          <ModalityWowBand
            kind="walk"
            stats={walk}
            lastStats={lastWeekModalities.walk}
            wow={weekOverWeekWalk}
          />
        </div>

        <div className="run-hero-targets">
          <MacroBar
            label="Run + walk this week"
            current={data.thisWeek.movingMin}
            target={weeklyTarget.minutesGoal}
            unit=" min"
            color="var(--metric-cardio)"
            targetHint={weeklyTarget.minutesGoalNote}
            remaining={
              data.thisWeek.movingMin > weeklyTarget.minutesGoal
                ? undefined
                : weeklyTarget.minutesRemaining
            }
            status={
              data.thisWeek.movingMin > weeklyTarget.minutesGoal
                ? 'over'
                : weeklyTarget.minutesRemaining <= 0 && data.thisWeek.movingMin > 0
                  ? 'win'
                  : 'neutral'
            }
            statusLabel={
              data.thisWeek.movingMin > weeklyTarget.minutesGoal
                ? `${data.thisWeek.movingMin - weeklyTarget.minutesGoal} min over baseline`
                : weeklyTarget.minutesRemaining <= 0 && data.thisWeek.movingMin > 0
                  ? 'At baseline'
                  : undefined
            }
          />
          {weeklyTarget.distanceKmGoal != null && (
            <MacroBar
              label="Run distance vs 4-wk avg"
              current={run.distanceKm}
              target={weeklyTarget.distanceKmGoal}
              unit=" km"
              color="var(--metric-strain)"
              targetHint={weeklyTarget.distanceKmGoalNote ?? undefined}
              remaining={weeklyTarget.distanceKmRemaining ?? undefined}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function ModalityWowBand({
  kind,
  stats,
  lastStats,
  wow,
}: {
  kind: 'run' | 'walk';
  stats: RunningModalityStats;
  lastStats: RunningModalityStats;
  wow: RunningWeekOverWeek;
}) {
  const label = kind === 'run' ? 'Run' : 'Walk';
  const sessionLabel = kind === 'run' ? 'Runs' : 'Walks';

  return (
    <div className={`run-wow-band run-wow-band-${kind}`}>
      <h2 className="run-wow-band-title">{label}</h2>
      <div className="run-wow-grid">
        <WowCell
          label="Distance"
          value={stats.distanceKm > 0 ? `${stats.distanceKm} km` : '-'}
          delta={
            lastStats.distanceKm > 0 || wow.distanceKmDelta !== 0
              ? formatDeltaKm(wow.distanceKmDelta)
              : null
          }
          tone={deltaTone(wow.distanceKmDelta)}
          sub={lastStats.distanceKm > 0 ? `last wk ${lastStats.distanceKm} km` : undefined}
        />
        <WowCell
          label={sessionLabel}
          value={String(stats.sessions)}
          delta={wow.runsDelta !== 0 ? `${wow.runsDelta > 0 ? '+' : ''}${wow.runsDelta}` : null}
          tone={deltaTone(wow.runsDelta)}
          sub={lastStats.sessions > 0 ? `last wk ${lastStats.sessions}` : undefined}
        />
        <WowCell
          label="Minutes"
          value={stats.movingMin > 0 ? `${stats.movingMin}` : '-'}
          unit={stats.movingMin > 0 ? 'min' : undefined}
          delta={wow.movingMinDelta !== 0 ? formatDeltaMin(wow.movingMinDelta) : null}
          tone={deltaTone(wow.movingMinDelta)}
          sub={lastStats.movingMin > 0 ? `last wk ${lastStats.movingMin} min` : undefined}
        />
        <WowCell
          label="Pace"
          value={stats.avgPaceMinPerKm != null ? formatPace(stats.avgPaceMinPerKm).replace('/km', '') : '-'}
          unit={stats.avgPaceMinPerKm != null ? '/km' : undefined}
          delta={formatPaceDelta(wow.avgPaceDeltaSec)}
          tone={deltaTone(wow.avgPaceDeltaSec ?? 0, true)}
          sub={
            lastStats.avgPaceMinPerKm != null ? `last wk ${formatPace(lastStats.avgPaceMinPerKm)}` : undefined
          }
        />
      </div>
    </div>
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
