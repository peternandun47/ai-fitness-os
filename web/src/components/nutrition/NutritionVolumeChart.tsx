import type { NutritionWeekBucket } from './nut-weekly';
import { weekStartMonday } from './nut-weekly';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { formatShortDate, todayIso } from '../training/utils';

export function NutritionVolumeChart({
  weeks,
  fourWeekAvgCalories,
}: {
  weeks: NutritionWeekBucket[];
  fourWeekAvgCalories: number | null;
}) {
  const currentWeek = weekStartMonday(todayIso());
  const maxCal = Math.max(...weeks.map((w) => w.totalCalories), fourWeekAvgCalories ?? 0, 1);
  const avgLinePct =
    fourWeekAvgCalories != null && fourWeekAvgCalories > 0
      ? Math.min(100, Math.round((fourWeekAvgCalories / maxCal) * 100))
      : null;

  return (
    <div className="nut-volume-chart">
      {fourWeekAvgCalories != null && (
        <div className="nut-volume-avg-row">
          <span className="nut-volume-avg-label">4-wk avg {fourWeekAvgCalories.toLocaleString()} kcal</span>
        </div>
      )}
      <div className="nut-volume-bars-wrap">
        {avgLinePct != null && (
          <div className="nut-volume-avg-line" style={{ bottom: `${avgLinePct}%` }} aria-hidden />
        )}
        <div className="nut-volume-bars" role="img" aria-label="Weekly calorie intake chart">
          {weeks.map((w) => {
            const pct = Math.round((w.totalCalories / maxCal) * 100);
            const label = formatShortDate(w.weekStart);
            const isCurrent = w.weekStart === currentWeek;
            const hasData = w.daysLogged > 0;
            const deltaHint =
              w.calorieDelta != null && w.calorieDelta !== 0
                ? ` · ${w.calorieDelta > 0 ? '+' : ''}${w.calorieDelta} kcal vs prior wk`
                : '';

            return (
              <div
                key={w.weekStart}
                className={`nut-volume-col${isCurrent ? ' nut-volume-col-current' : ''}${hasData ? ' nut-volume-col-active' : ''}`}
                title={`${label}: ${w.totalCalories} kcal · ${w.totalProtein}g protein · ${w.daysLogged} days${deltaHint}`}
              >
                <span className="nut-volume-value">
                  {w.totalCalories > 0 ? (
                    <>
                      {w.totalCalories.toLocaleString()}
                      <small>kcal</small>
                    </>
                  ) : (
                    <span className="nut-volume-value-empty">-</span>
                  )}
                </span>
                <div className="nut-volume-track">
                  <div
                    className="nut-volume-fill"
                    style={{ height: `${Math.max(pct, hasData ? 10 : 0)}%` }}
                  />
                </div>
                <span className="nut-volume-day">{stripYearFromChartLabel(label)}</span>
                {w.daysLogged > 0 && <span className="nut-volume-days">{w.daysLogged}d</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
