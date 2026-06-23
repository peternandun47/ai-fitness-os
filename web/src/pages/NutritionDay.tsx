import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, NutritionDayResponse } from '../lib/api';
import { MacroBar } from '../components/MacroBar';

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
      <div className="nutrition-page">
        <div className="nutrition-skeleton" aria-hidden />
      </div>
    );
  }

  return (
    <div className="nutrition-page">
      <header className="page-header nutrition-header">
        <div>
          <p className="eyebrow">Nutrition</p>
          <h1 className="page-title">{formatDateLabel(data.date, data.isToday)}</h1>
          <p className="page-subtitle">
            {data.dayType.replace(/_/g, ' ')} day · target {data.targets.caloriesKcal} kcal · {data.targets.proteinG}g protein
            {data.targets.adjustmentReason ? ` · ${data.targets.adjustmentReason}` : ''}
          </p>
        </div>
        <div className="nutrition-header-actions">
          <div className="date-nav">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate(`/food/${shiftDate(date, -1)}`)} aria-label="Previous day">
              ←
            </button>
            {!data.isToday && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/food')}>
                Today
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => navigate(`/food/${shiftDate(date, 1)}`)}
              disabled={shiftDate(date, 1) > new Date().toISOString().split('T')[0]}
              aria-label="Next day"
            >
              →
            </button>
          </div>
          <Link to="/food/history" className="btn btn-outline btn-sm">
            History
          </Link>
          <Link to="/chat" className="btn btn-outline btn-sm">
            Coach
          </Link>
        </div>
      </header>

      <section className="card nutrition-summary-card">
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
        {data.isToday && (
          <p className="nutrition-range-note">
            Colors compare your progress to time-of-day pace — green is winning, amber is watch, red is behind or over.
          </p>
        )}
      </section>

      <section className="card">
        <div className="card-title-row">
          <h2 className="card-title">Meals</h2>
          <span className="card-meta">{data.meals.length} logged</span>
        </div>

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
                                <td>{item.confidence != null ? `${Math.round(item.confidence * 100)}%` : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="nutrition-no-items">No parsed items for this meal.</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="dash-empty">
            <p>No meals logged{data.isToday ? ' yet today' : ` on ${formatDateLabel(data.date, false)}`}.</p>
            {data.isToday && <p className="nutrition-empty-hint">Use the form below or log via Chat.</p>}
          </div>
        )}
      </section>

      {data.isToday && (
        <section className="card">
          <h2 className="card-title">Log meal</h2>
          <p className="card-subtitle">
            Log here or tell Coach in chat — both update your nutrition ledger and coach memory.
          </p>
          <div className="segmented">
            {MEALS.map((m) => (
              <button
                key={m}
                type="button"
                className={`segment${mealType === m ? ' active' : ''}`}
                onClick={() => setMealType(m)}
              >
                {m}
              </button>
            ))}
          </div>

          <textarea
            className="textarea"
            placeholder={examples.length > 0 ? 'Describe the meal…' : 'Describe the meal: portions, prep, oil if known'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={log} disabled={logging}>
            {logging ? 'Parsing…' : 'Log meal'}
          </button>

          {logResult && (
            <div className={`alert ${logResult.startsWith('Error') ? 'alert-error' : 'alert-success'}`} style={{ marginTop: '1rem', marginBottom: 0 }}>
              {logResult}
            </div>
          )}

          {examples.length > 0 && (
            <div className="nutrition-examples">
              <p className="nutrition-examples-label">Recent examples</p>
              <div className="example-list">
                {examples.map((ex) => (
                  <button key={ex} type="button" className="example-btn" onClick={() => setText(ex)}>
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
