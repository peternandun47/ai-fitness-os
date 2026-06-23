import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, NutritionDayResponse } from '../lib/api';
import { MacroBar } from '../components/MacroBar';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

function formatDateLabel(iso: string, isToday: boolean): string {
  if (isToday) return 'Today';
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function shiftDate(iso: string, delta: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  return d.toISOString().split('T')[0];
}

export default function NutritionDayPage() {
  const { date: dateParam } = useParams();
  const navigate = useNavigate();
  const date = dateParam ?? new Date().toISOString().split('T')[0];

  const [data, setData] = useState<NutritionDayResponse | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [mealType, setMealType] = useState<(typeof MEALS)[number]>('lunch');
  const [logging, setLogging] = useState(false);
  const [logResult, setLogResult] = useState<string | null>(null);
  const [examples, setExamples] = useState<string[]>([]);
  const [expandedMeals, setExpandedMeals] = useState<Set<string>>(new Set());

  const loadDay = useCallback(async () => {
    setData(await api.getNutritionDay(date));
    setError('');
  }, [date]);

  useEffect(() => {
    let cancelled = false;
    void loadDay().catch((e) => {
      if (!cancelled) setError(String(e));
    });
    return () => {
      cancelled = true;
    };
  }, [loadDay]);

  useEffect(() => {
    if (!data?.isToday) return;
    api.getFoodRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});
  }, [data?.isToday]);

  const log = async () => {
    if (!text.trim() || !data?.isToday) return;
    setLogging(true);
    setLogResult(null);
    try {
      const res = await api.logFood(text, mealType);
      setLogResult(
        `Logged ${Math.round(res.totals.caloriesBest)} kcal · ${res.totals.proteinBest}g protein · ${Math.round(res.totals.confidence * 100)}% confidence`
      );
      setText('');
      await loadDay();
      const recent = await api.getFoodRecentExamples();
      setExamples(recent.examples);
    } catch (e) {
      setLogResult(`Error: ${e}`);
    } finally {
      setLogging(false);
    }
  };

  const toggleMeal = (id: string) => {
    setExpandedMeals((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) {
    return (
      <div className="ui-page ui-page-utility nutrition-page">
        <div className="nutrition-skeleton" aria-hidden />
      </div>
    );
  }

  return (
    <div className="ui-page ui-page-utility nutrition-page">
      <PageHeader
        eyebrow="Nutrition"
        title={formatDateLabel(data.date, data.isToday)}
        subtitle={`${data.dayType.replace(/_/g, ' ')} day · target ${data.targets.caloriesKcal} kcal · ${data.targets.proteinG}g protein${data.targets.adjustmentReason ? ` · ${data.targets.adjustmentReason}` : ''}`}
        actions={
          <div className="nutrition-header-actions">
            <div className="date-nav">
              <button type="button" className="ui-btn ui-btn-sm" onClick={() => navigate(`/food/${shiftDate(date, -1)}`)} aria-label="Previous day">
                ←
              </button>
              {!data.isToday && (
                <button type="button" className="ui-btn ui-btn-sm" onClick={() => navigate('/food')}>
                  Today
                </button>
              )}
              <button
                type="button"
                className="ui-btn ui-btn-sm"
                onClick={() => navigate(`/food/${shiftDate(date, 1)}`)}
                disabled={shiftDate(date, 1) > new Date().toISOString().split('T')[0]}
                aria-label="Next day"
              >
                →
              </button>
            </div>
            <HeaderLink to="/food/history">History</HeaderLink>
            <HeaderLink to="/chat" primary>Log with Coach</HeaderLink>
          </div>
        }
      />

      <div className="ui-coach-cta">
        <p>Fastest way to log meals — tell Coach what you ate.</p>
        <HeaderLink to="/chat" primary>Open Coach</HeaderLink>
      </div>

      <Panel title="Day summary" accent="calories" className="nutrition-summary-panel">
        <div className={`nutrition-day-score nutrition-day-score-${data.dayScore.status}`}>
          <span className="nutrition-day-score-label">{data.dayScore.label}</span>
          <p className="nutrition-day-score-summary">{data.dayScore.summary}</p>
        </div>

        <div className="nutrition-macro-grid">
          {data.macros.map((m) => (
            <MacroBar
              key={m.key}
              macroKey={m.key}
              label={m.label}
              current={m.eaten}
              target={m.target}
              unit={m.unit}
              remaining={m.remaining}
              status={m.status}
              statusLabel={m.statusLabel}
            />
          ))}
        </div>

        <div className="macro-secondary">
          <span>Meals <strong>{data.totals.mealCount}</strong></span>
          {data.totals.avgConfidence != null && (
            <span>Avg confidence <strong>{Math.round(data.totals.avgConfidence * 100)}%</strong></span>
          )}
          <span className="nutrition-fiber-note">Fiber estimated from logged items</span>
        </div>
        {data.targets.calorieRangeMin != null && data.targets.calorieRangeMax != null && (
          <p className="nutrition-range-note">
            Calorie range {data.targets.calorieRangeMin}–{data.targets.calorieRangeMax} kcal
          </p>
        )}
      </Panel>

      <Panel title={`Meals · ${data.meals.length} logged`}>
        {data.meals.length > 0 ? (
          <ul className="nutrition-meal-list">
            {data.meals.map((meal) => {
              const open = expandedMeals.has(meal.id);
              return (
                <li key={meal.id} className="nutrition-meal-card">
                  <button type="button" className="nutrition-meal-head" onClick={() => toggleMeal(meal.id)}>
                    <div className="nutrition-meal-head-main">
                      <span className="meal-type">{meal.mealType}</span>
                      <span className="nutrition-meal-time">{formatTime(meal.loggedAt)}</span>
                      <p className="nutrition-meal-text">{meal.rawInputText ?? 'Logged meal'}</p>
                    </div>
                    <div className="nutrition-meal-head-side">
                      <span className="meal-macros">
                        {meal.calories} kcal · {meal.protein}g P
                      </span>
                      <span className="nutrition-expand">{open ? '▾' : '▸'}</span>
                    </div>
                  </button>

                  {open && (
                    <div className="nutrition-meal-detail">
                      <div className="nutrition-meal-stats">
                        <span>{meal.fat}g fat</span>
                        <span>{meal.carbs}g carbs</span>
                        <span>{Math.round(meal.confidence * 100)}% confidence</span>
                        <span>via {meal.source}</span>
                        {meal.caloriesMin > 0 && meal.caloriesMax > 0 && (
                          <span>range {meal.caloriesMin}–{meal.caloriesMax} kcal</span>
                        )}
                      </div>

                      {meal.assumptions.length > 0 && (
                        <p className="nutrition-assumptions">
                          Assumptions: {meal.assumptions.join('; ')}
                        </p>
                      )}

                      {meal.items.length > 0 ? (
                        <table className="nutrition-items-table">
                          <thead>
                            <tr>
                              <th>Item</th>
                              <th>Qty</th>
                              <th>Cal</th>
                              <th>P</th>
                              <th>F</th>
                              <th>C</th>
                              <th>Conf</th>
                            </tr>
                          </thead>
                          <tbody>
                            {meal.items.map((item) => (
                              <tr key={item.id}>
                                <td>
                                  <span className="nutrition-item-name">{item.displayName}</span>
                                  <span className="nutrition-item-prep">{item.prepState}</span>
                                </td>
                                <td>{item.quantityG}g</td>
                                <td>
                                  {item.calories}
                                  {item.caloriesMin != null && item.caloriesMax != null && (
                                    <span className="nutrition-item-range"> ({item.caloriesMin}–{item.caloriesMax})</span>
                                  )}
                                </td>
                                <td>{item.protein}</td>
                                <td>{item.fat}</td>
                                <td>{item.carbs}</td>
                                <td>{Math.round((item.confidence ?? 0) * 100)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="ui-empty">
            No meals logged yet.
            <HeaderLink to="/chat" className="ui-empty-cta">Log with Coach</HeaderLink>
          </div>
        )}
      </Panel>

      {data.isToday && (
        <Panel title="Quick log">
          <div className="segmented">
            {MEALS.map((m) => (
              <button
                key={m}
                type="button"
                className={mealType === m ? 'active' : ''}
                onClick={() => setMealType(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <textarea
            className="input"
            rows={3}
            placeholder="e.g. Lunch: chicken rice bowl, greek yogurt"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" className="ui-btn ui-btn-primary" onClick={log} disabled={logging || !text.trim()}>
              {logging ? 'Logging…' : 'Log meal'}
            </button>
            <HeaderLink to="/chat">Use Coach instead</HeaderLink>
          </div>
          {logResult && <p className="nutrition-range-note" style={{ marginTop: '0.75rem' }}>{logResult}</p>}
          {examples.length > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <p className="nutrition-range-note">Recent examples</p>
              <div className="coach-quick-actions" style={{ marginTop: '0.35rem' }}>
                {examples.slice(0, 4).map((ex) => (
                  <button key={ex} type="button" className="coach-quick-btn" onClick={() => setText(ex)}>
                    {ex.length > 40 ? `${ex.slice(0, 40)}…` : ex}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
