import type { RunningWeekBucket } from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { formatShortDate, todayIso } from '../training/utils';

function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function RunningVolumeChart({ weeks }: { weeks: RunningWeekBucket[] }) {
  const maxKm = Math.max(...weeks.map((w) => w.distanceKm), 1);
  const currentWeek = weekStartMonday(todayIso());

  return (
    <div className="run-volume-chart">
      <div className="run-volume-bars" role="img" aria-label="Weekly running distance chart">
        {weeks.map((w) => {
          const pct = Math.round((w.distanceKm / maxKm) * 100);
          const label = formatShortDate(w.weekStart);
          const isCurrent = w.weekStart === currentWeek;
          const hasData = w.runs > 0;

          return (
            <div
              key={w.weekStart}
              className={`run-volume-col${isCurrent ? ' run-volume-col-current' : ''}${hasData ? ' run-volume-col-active' : ''}`}
              title={`${label}: ${w.distanceKm} km · ${w.runs} runs · ${w.movingMin} min`}
            >
              <span className="run-volume-value">
                {w.distanceKm > 0 ? (
                  <>
                    {w.distanceKm}
                    <small>km</small>
                  </>
                ) : (
                  <span className="run-volume-value-empty">—</span>
                )}
              </span>
              <div className="run-volume-track">
                <div
                  className="run-volume-fill"
                  style={{ height: `${Math.max(pct, hasData ? 10 : 0)}%` }}
                />
              </div>
              <span className="run-volume-day">{stripYearFromChartLabel(label)}</span>
              {w.runs > 0 && <span className="run-volume-runs">{w.runs}×</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
