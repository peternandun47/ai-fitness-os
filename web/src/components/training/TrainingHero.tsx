import type { TrainingDashboardResponse } from '../../lib/api';
import { MacroBar } from '../MacroBar';

function deltaTone(delta: number): 'up' | 'down' | 'flat' {
  if (Math.abs(delta) < 0.5) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

function formatDeltaInt(delta: number, unit = ''): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta}${unit}`;
}

export function TrainingHero({ data }: { data: TrainingDashboardResponse }) {
  const { thisWeek, lastWeek, weekOverWeek, weeklyTarget } = data;

  return (
    <section className="trn-hero" aria-label="Strength training summary">
      <div className="trn-hero-ambient" aria-hidden />
      <div className="trn-hero-glow" aria-hidden />

      <div className="trn-hero-inner">
        <div className="trn-wow-band">
          <h2 className="trn-wow-band-title">Strength this week</h2>
          <div className="trn-wow-grid">
            <WowCell
              label="Volume"
              value={thisWeek.totalVolumeKg > 0 ? thisWeek.totalVolumeKg.toLocaleString() : '-'}
              unit={thisWeek.totalVolumeKg > 0 ? 'kg' : undefined}
              delta={
                lastWeek.totalVolumeKg > 0 || weekOverWeek.volumeKgDelta !== 0
                  ? formatDeltaInt(weekOverWeek.volumeKgDelta, ' kg')
                  : null
              }
              tone={deltaTone(weekOverWeek.volumeKgDelta)}
              sub={lastWeek.totalVolumeKg > 0 ? `last wk ${lastWeek.totalVolumeKg.toLocaleString()} kg` : undefined}
            />
            <WowCell
              label="Sessions"
              value={String(thisWeek.strengthSessions)}
              delta={
                weekOverWeek.sessionsDelta !== 0 ? formatDeltaInt(weekOverWeek.sessionsDelta) : null
              }
              tone={deltaTone(weekOverWeek.sessionsDelta)}
              sub={lastWeek.strengthSessions > 0 ? `last wk ${lastWeek.strengthSessions}` : undefined}
            />
            <WowCell
              label="Sets"
              value={thisWeek.totalSets > 0 ? String(thisWeek.totalSets) : '-'}
              delta={weekOverWeek.setsDelta !== 0 ? formatDeltaInt(weekOverWeek.setsDelta) : null}
              tone={deltaTone(weekOverWeek.setsDelta)}
              sub={lastWeek.totalSets > 0 ? `last wk ${lastWeek.totalSets}` : undefined}
            />
            <WowCell
              label="Time"
              value={thisWeek.liftingMin > 0 ? String(thisWeek.liftingMin) : '-'}
              unit={thisWeek.liftingMin > 0 ? 'min' : undefined}
              delta={
                weekOverWeek.liftingMinDelta !== 0 ? formatDeltaInt(weekOverWeek.liftingMinDelta, ' min') : null
              }
              tone={deltaTone(weekOverWeek.liftingMinDelta)}
              sub={lastWeek.liftingMin > 0 ? `last wk ${lastWeek.liftingMin} min` : undefined}
            />
          </div>
        </div>

        <div className="trn-hero-targets">
          {weeklyTarget.volumeKgGoal != null && (
            <MacroBar
              label="Weekly lifting volume"
              current={thisWeek.totalVolumeKg}
              target={weeklyTarget.volumeKgGoal}
              unit=" kg"
              color="var(--trn-accent, #3b82f6)"
              targetHint={weeklyTarget.volumeGoalNote}
              remaining={weeklyTarget.volumeKgRemaining ?? undefined}
              status={
                thisWeek.totalVolumeKg >= weeklyTarget.volumeKgGoal
                  ? 'win'
                  : thisWeek.totalVolumeKg > 0
                    ? 'neutral'
                    : undefined
              }
              statusLabel={
                thisWeek.totalVolumeKg >= weeklyTarget.volumeKgGoal ? 'At 4-wk baseline' : undefined
              }
            />
          )}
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
    <div className="trn-wow-cell">
      <span className="trn-wow-label">{label}</span>
      <span className="trn-wow-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {delta && <span className={`trn-wow-delta trn-wow-delta-${tone}`}>{delta}</span>}
      {sub && <span className="trn-wow-sub">{sub}</span>}
    </div>
  );
}
