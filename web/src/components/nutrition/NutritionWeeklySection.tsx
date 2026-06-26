import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { NutritionHistoryResponse } from '../../lib/api';
import { StatTile } from '../StatTile';
import { buildNutritionWeekBuckets, fourWeekAvgCalories } from './nut-weekly';
import { NutritionVolumeChart } from './NutritionVolumeChart';
import { NutritionWeeklyBreakdown } from './NutritionWeeklyBreakdown';

type SectionTab = 'weekly' | 'summary';

function formatDayLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  const today = new Date().toISOString().slice(0, 10);
  if (iso === today) return 'Today';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function NutritionWeeklySection({ history }: { history: NutritionHistoryResponse }) {
  const [tab, setTab] = useState<SectionTab>('weekly');
  const weeks = buildNutritionWeekBuckets(history.days, 8);
  const avgCal = fourWeekAvgCalories(weeks);

  return (
    <section className="ui-panel nut-bento-weekly nut-bento-chart">
      <div className="ui-panel-head nut-panel-head-tabs">
        <div className="nut-panel-tabs" role="tablist" aria-label="Weekly nutrition views">
          <button
            type="button"
            role="tab"
            id="nut-tab-weekly"
            aria-selected={tab === 'weekly'}
            aria-controls="nut-panel-weekly"
            className={`nut-panel-tab${tab === 'weekly' ? ' nut-panel-tab-active' : ''}`}
            onClick={() => setTab('weekly')}
          >
            Weekly intake
          </button>
          <button
            type="button"
            role="tab"
            id="nut-tab-summary"
            aria-selected={tab === 'summary'}
            aria-controls="nut-panel-summary"
            className={`nut-panel-tab${tab === 'summary' ? ' nut-panel-tab-active' : ''}`}
            onClick={() => setTab('summary')}
          >
            Period summary
          </button>
        </div>
      </div>

      <div className="ui-panel-body">
        {tab === 'weekly' ? (
          <div id="nut-panel-weekly" role="tabpanel" aria-labelledby="nut-tab-weekly" className="nut-weekly-panel">
            <NutritionVolumeChart weeks={weeks} fourWeekAvgCalories={avgCal} />
            <NutritionWeeklyBreakdown weeks={weeks} />
          </div>
        ) : (
          <div id="nut-panel-summary" role="tabpanel" aria-labelledby="nut-tab-summary">
            <p className="nut-history-range-label">
              {history.startDate} → {history.endDate}
            </p>
            <div className="nut-history-stats">
              <StatTile label="Days logged" value={`${history.summary.daysLogged} / ${history.summary.daysInRange}`} />
              <StatTile
                label="Avg calories"
                value={history.summary.avgCaloriesEaten != null ? String(history.summary.avgCaloriesEaten) : '—'}
                unit="kcal"
              />
              <StatTile
                label="Avg protein"
                value={history.summary.avgProteinEaten != null ? String(history.summary.avgProteinEaten) : '—'}
                unit="g"
              />
              <StatTile label="Protein hit rate" value={String(history.summary.proteinHitRate)} unit="%" />
            </div>
            <p className="nut-history-totals">
              Period total: {history.summary.totalCaloriesEaten.toLocaleString()} kcal ·{' '}
              {history.summary.totalProteinEaten}g protein
            </p>
            <div className="nut-history-table-wrap nut-history-table-compact">
              <table className="nut-history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Cal</th>
                    <th>P</th>
                    <th>F</th>
                    <th>C</th>
                    <th>Fib</th>
                    <th>Hit</th>
                  </tr>
                </thead>
                <tbody>
                  {history.days
                    .filter((d) => d.mealCount > 0)
                    .slice(0, 14)
                    .map((day) => (
                      <tr key={day.date}>
                        <td>
                          <Link to={`/food/${day.date}`} className="nut-history-day-link">
                            {formatDayLabel(day.date)}
                          </Link>
                        </td>
                        <td>{day.caloriesEaten.toLocaleString()}</td>
                        <td>{day.proteinEaten}g</td>
                        <td>{day.fatEaten}g</td>
                        <td>{day.carbsEaten}g</td>
                        <td>{day.fiberEaten}g</td>
                        <td>
                          <span className={`nut-hit-badge${day.proteinHit ? ' nut-hit-badge-yes' : ''}`}>
                            {day.proteinHit ? '✓' : '—'}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
