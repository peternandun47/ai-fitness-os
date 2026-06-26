import type { TrainingWeekBucket } from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { formatShortDate, todayIso } from './utils';

function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function TrainingVolumeChart({
  weeks,
  fourWeekAvgVolumeKg,
}: {
  weeks: TrainingWeekBucket[];
  fourWeekAvgVolumeKg: number | null;
}) {
  const currentWeek = weekStartMonday(todayIso());
  const maxKg = Math.max(...weeks.map((w) => w.totalVolumeKg), fourWeekAvgVolumeKg ?? 0, 1);
  const avgLinePct =
    fourWeekAvgVolumeKg != null && fourWeekAvgVolumeKg > 0
      ? Math.min(100, Math.round((fourWeekAvgVolumeKg / maxKg) * 100))
      : null;

  return (
    <div className="trn-volume-chart">
      {fourWeekAvgVolumeKg != null && (
        <div className="trn-volume-avg-row">
          <span className="trn-volume-avg-label">4-wk avg {fourWeekAvgVolumeKg.toLocaleString()} kg</span>
        </div>
      )}
      <div className="trn-volume-bars-wrap">
        {avgLinePct != null && (
          <div className="trn-volume-avg-line" style={{ bottom: `${avgLinePct}%` }} aria-hidden />
        )}
        <div className="trn-volume-bars" role="img" aria-label="Weekly lifting volume chart">
          {weeks.map((w) => {
            const pct = Math.round((w.totalVolumeKg / maxKg) * 100);
            const label = formatShortDate(w.weekStart);
            const isCurrent = w.weekStart === currentWeek;
            const hasData = w.strengthSessions > 0;
            const deltaHint =
              w.volumeDeltaKg != null && w.volumeDeltaKg !== 0
                ? ` · ${w.volumeDeltaKg > 0 ? '+' : ''}${w.volumeDeltaKg} kg vs prior wk`
                : '';

            return (
              <div
                key={w.weekStart}
                className={`trn-volume-col${isCurrent ? ' trn-volume-col-current' : ''}${hasData ? ' trn-volume-col-active' : ''}`}
                title={`${label}: ${w.totalVolumeKg} kg · ${w.strengthSessions} sessions · ${w.totalSets} sets${deltaHint}`}
              >
                <span className="trn-volume-value">
                  {w.totalVolumeKg > 0 ? (
                    <>
                      {w.totalVolumeKg.toLocaleString()}
                      <small>kg</small>
                    </>
                  ) : (
                    <span className="trn-volume-value-empty">-</span>
                  )}
                </span>
                <div className="trn-volume-track">
                  <div
                    className="trn-volume-fill"
                    style={{ height: `${Math.max(pct, hasData ? 10 : 0)}%` }}
                  />
                </div>
                <span className="trn-volume-day">{stripYearFromChartLabel(label)}</span>
                {w.strengthSessions > 0 && <span className="trn-volume-sessions">{w.strengthSessions}×</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
