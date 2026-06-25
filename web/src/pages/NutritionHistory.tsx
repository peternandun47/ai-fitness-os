import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, NutritionHistoryResponse } from '../lib/api';
import { StatTile } from '../components/StatTile';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { Alert } from '../components/ui/Alert';
import { Panel } from '../components/ui/Panel';

type Preset = '7d' | '30d' | 'custom';

function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

function shiftDate(iso: string, delta: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  return d.toISOString().split('T')[0];
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  const today = todayIso();
  if (iso === today) return 'Today';
  const yesterday = shiftDate(today, -1);
  if (iso === yesterday) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function presetRange(preset: '7d' | '30d'): { start: string; end: string } {
  const end = todayIso();
  return { start: shiftDate(end, preset === '30d' ? -29 : -6), end };
}

export default function NutritionHistoryPage() {
  const [preset, setPreset] = useState<Preset>('7d');
  const [customStart, setCustomStart] = useState(shiftDate(todayIso(), -13));
  const [customEnd, setCustomEnd] = useState(todayIso());
  const [data, setData] = useState<NutritionHistoryResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const range = useMemo(() => {
    if (preset === 'custom') return { start: customStart, end: customEnd };
    return presetRange(preset);
  }, [preset, customStart, customEnd]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res =
        preset === 'custom'
          ? await api.getNutritionHistory({ start: range.start, end: range.end })
          : await api.getNutritionHistory({ preset });
      setData(res);
      setError('');
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [preset, range.start, range.end]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="ui-page nut-page nut-page-history">
      <PageHeader
        eyebrow="Nutrition"
        title="History"
        subtitle="Daily totals and protein hit rate across any interval."
        actions={<HeaderLink to="/food">Today</HeaderLink>}
      />

      <Panel title="Date range" className="nut-history-range-panel">
        <div className="segmented nut-segmented nut-history-tabs">
          {(['7d', '30d', 'custom'] as const).map((p) => (
            <button
              key={p}
              type="button"
              className={`segment${preset === p ? ' active' : ''}`}
              onClick={() => setPreset(p)}
            >
              {p === '7d' ? '7 days' : p === '30d' ? '30 days' : 'Custom'}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="nut-history-custom">
            <label className="nut-history-date-field">
              <span>From</span>
              <input type="date" value={customStart} max={customEnd} onChange={(e) => setCustomStart(e.target.value)} />
            </label>
            <label className="nut-history-date-field">
              <span>To</span>
              <input type="date" value={customEnd} min={customStart} max={todayIso()} onChange={(e) => setCustomEnd(e.target.value)} />
            </label>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => void load()} disabled={loading}>
              Apply
            </button>
          </div>
        )}
      </Panel>

      {error && <Alert tone="error">{error}</Alert>}

      {data && (
        <>
          <section className="nut-history-hero">
            <p className="nut-history-range-label">
              {data.startDate} → {data.endDate}
            </p>
            <div className="nut-history-stats">
              <StatTile label="Days logged" value={`${data.summary.daysLogged} / ${data.summary.daysInRange}`} />
              <StatTile
                label="Avg calories"
                value={data.summary.avgCaloriesEaten != null ? String(data.summary.avgCaloriesEaten) : '-'}
                unit="kcal"
              />
              <StatTile
                label="Avg protein"
                value={data.summary.avgProteinEaten != null ? String(data.summary.avgProteinEaten) : '-'}
                unit="g"
              />
              <StatTile label="Protein hit rate" value={String(data.summary.proteinHitRate)} unit="%" />
            </div>
            <p className="nut-history-totals">
              Period total: {data.summary.totalCaloriesEaten.toLocaleString()} kcal ·{' '}
              {data.summary.totalProteinEaten}g protein
            </p>
          </section>

          <Panel title="Daily breakdown" className="nut-history-table-panel">
            <p className="nut-history-table-hint">Tap a day to see full meal detail.</p>
            <div className="nut-history-table-wrap">
              <table className="nut-history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Meals</th>
                    <th>Calories</th>
                    <th>Protein</th>
                    <th>Target</th>
                    <th>Left</th>
                    <th>Hit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((day) => {
                    const calPct =
                      day.mealCount > 0 && day.caloriesTarget > 0
                        ? Math.min(100, Math.round((day.caloriesEaten / day.caloriesTarget) * 100))
                        : 0;
                    return (
                      <tr key={day.date} className={day.mealCount === 0 ? 'nut-history-row-empty' : ''}>
                        <td>
                          <Link to={`/food/${day.date}`} className="nut-history-day-link">
                            <span className="nut-history-day-label">{formatDayLabel(day.date)}</span>
                            <span className="nut-history-day-iso">{day.date}</span>
                            {day.mealCount > 0 && (
                              <span className="nut-history-day-bar" aria-hidden>
                                <span className="nut-history-day-bar-fill" style={{ width: `${calPct}%` }} />
                              </span>
                            )}
                          </Link>
                        </td>
                        <td>{day.mealCount || '-'}</td>
                        <td>{day.mealCount ? day.caloriesEaten.toLocaleString() : '-'}</td>
                        <td>{day.mealCount ? `${day.proteinEaten}g` : '-'}</td>
                        <td className="nut-history-muted">
                          {day.caloriesTarget.toLocaleString()} kcal · {day.proteinTarget}g
                        </td>
                        <td>{day.mealCount ? day.caloriesRemaining.toLocaleString() : '-'}</td>
                        <td>
                          {day.mealCount > 0 ? (
                            <span className={`nut-hit-badge${day.proteinHit ? ' nut-hit-badge-yes' : ''}`}>
                              {day.proteinHit ? '✓' : '-'}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {loading && !data && <div className="nut-skeleton" aria-hidden />}
    </div>
  );
}
