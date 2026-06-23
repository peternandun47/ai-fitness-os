import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, NutritionHistoryResponse } from '../lib/api';
import { StatTile } from '../components/StatTile';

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
    <div className="nutrition-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Nutrition</p>
          <h1 className="page-title">History</h1>
          <p className="page-subtitle">Daily totals and protein hit rate across any interval.</p>
        </div>
        <Link to="/food" className="btn btn-outline btn-sm">
          Today
        </Link>
      </header>

      <section className="card">
        <div className="segmented nutrition-preset-tabs">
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
          <div className="nutrition-custom-range">
            <label>
              From
              <input type="date" value={customStart} max={customEnd} onChange={(e) => setCustomStart(e.target.value)} />
            </label>
            <label>
              To
              <input type="date" value={customEnd} min={customStart} max={todayIso()} onChange={(e) => setCustomEnd(e.target.value)} />
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void load()} disabled={loading}>
              Apply
            </button>
          </div>
        )}
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      {data && (
        <>
          <section className="card nutrition-history-summary">
            <h2 className="card-title">
              {data.startDate} → {data.endDate}
            </h2>
            <div className="stat-grid stat-grid-4">
              <StatTile label="Days logged" value={`${data.summary.daysLogged} / ${data.summary.daysInRange}`} />
              <StatTile
                label="Avg calories"
                value={data.summary.avgCaloriesEaten != null ? String(data.summary.avgCaloriesEaten) : '—'}
                unit="kcal"
              />
              <StatTile
                label="Avg protein"
                value={data.summary.avgProteinEaten != null ? String(data.summary.avgProteinEaten) : '—'}
                unit="g"
              />
              <StatTile label="Protein hit rate" value={String(data.summary.proteinHitRate)} unit="%" />
            </div>
            <p className="nutrition-history-totals">
              Period total: {data.summary.totalCaloriesEaten.toLocaleString()} kcal · {data.summary.totalProteinEaten}g protein
            </p>
          </section>

          <section className="card">
            <h2 className="card-title">Daily breakdown</h2>
            <p className="card-subtitle">Tap a day to see full meal detail.</p>

            <div className="nutrition-history-table-wrap">
              <table className="nutrition-history-table">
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
                  {data.days.map((day) => (
                    <tr key={day.date} className={day.mealCount === 0 ? 'nutrition-history-row-empty' : ''}>
                      <td>
                        <Link to={`/food/${day.date}`} className="nutrition-history-day-link">
                          {formatDayLabel(day.date)}
                          <span className="nutrition-history-iso">{day.date}</span>
                        </Link>
                      </td>
                      <td>{day.mealCount || '—'}</td>
                      <td>{day.mealCount ? day.caloriesEaten : '—'}</td>
                      <td>{day.mealCount ? `${day.proteinEaten}g` : '—'}</td>
                      <td className="nutrition-history-muted">
                        {day.caloriesTarget} kcal · {day.proteinTarget}g
                      </td>
                      <td>{day.mealCount ? day.caloriesRemaining : '—'}</td>
                      <td>
                        {day.mealCount > 0 ? (
                          <span className={`nutrition-hit-badge${day.proteinHit ? ' hit' : ''}`}>
                            {day.proteinHit ? '✓' : '—'}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {loading && !data && <div className="nutrition-skeleton" aria-hidden />}
    </div>
  );
}
