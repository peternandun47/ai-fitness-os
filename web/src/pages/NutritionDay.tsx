import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, NutritionDayResponse, NutritionHistoryResponse } from '../lib/api';
import { MacroBar } from '../components/MacroBar';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { Panel } from '../components/ui/Panel';
import { addDays, formatDayType, todayIso } from '../components/training/utils';
import { useFocusOnHash } from '../hooks/useFocusOnHash';
import { NutritionHero } from '../components/nutrition/NutritionHero';
import { AiInsightCta } from '../components/ui/AiInsightCta';
import { NutritionViewTabs, type NutritionView } from '../components/nutrition/NutritionViewTabs';
import { NutritionWeeklySection } from '../components/nutrition/NutritionWeeklySection';
import {
  buildNutritionWeekBuckets,
  nutritionDashboardHistoryRange,
  weekStartMonday,
} from '../components/nutrition/nut-weekly';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

function formatDateLabel(iso: string, isToday: boolean): string {
  if (isToday) return 'Today';
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function dayTypeLabel(dayType: string): string {
  return formatDayType(dayType);
}

function dayTypeTone(dayType: string): 'neutral' | 'leg' | 'good' | 'moderate' {
  if (dayType.includes('leg')) return 'leg';
  if (dayType.includes('rest')) return 'neutral';
  if (dayType.includes('train')) return 'moderate';
  return 'good';
}

function mealTypeLabel(mealType: string): string {
  return mealType.charAt(0).toUpperCase() + mealType.slice(1);
}

function NutHeroMetric({
  label,
  value,
  unit,
  sub,
  accent,
}: {
  label: string;
  value: number;
  unit: string;
  sub: string;
  accent: 'cal' | 'protein';
}) {
  return (
    <div className={`nut-hero-metric nut-hero-metric-${accent}`}>
      <span className="nut-hero-metric-label">{label}</span>
      <div className="nut-hero-metric-value-row">
        <span className="nut-hero-metric-value">{value.toLocaleString()}</span>
        <span className="nut-hero-metric-unit">{unit}</span>
      </div>
      <span className="nut-hero-metric-sub">{sub}</span>
    </div>
  );
}

export default function NutritionDayPage() {
  const { date: dateParam } = useParams();
  return <NutritionDay key={dateParam ?? 'today'} dateParam={dateParam} />;
}

function NutritionDay({ dateParam }: { dateParam?: string }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const view: NutritionView = searchParams.get('view') === 'weekly' ? 'weekly' : 'daily';

  const [data, setData] = useState<NutritionDayResponse | null>(null);
  const [history, setHistory] = useState<NutritionHistoryResponse | null>(null);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [text, setText] = useState('');
  const [mealType, setMealType] = useState<(typeof MEALS)[number]>('lunch');
  const [logging, setLogging] = useState(false);
  const logInFlight = useRef(false);
  const [logResult, setLogResult] = useState<string | null>(null);
  const [examples, setExamples] = useState<string[]>([]);
  const [expandedMeals, setExpandedMeals] = useState<Set<string>>(new Set());
  const [aiInsightLoading, setAiInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState('');
  const date = data?.date ?? dateParam ?? todayIso();
  useFocusOnHash('log-meal', view === 'daily' && Boolean(data?.isToday));

  const loadDay = useCallback(async () => {
    setError('');
    try {
      setData(await api.getNutritionDay(dateParam));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this day.');
    }
  }, [dateParam]);

  const loadAiInsight = async () => {
    setAiInsightLoading(true);
    setInsightError('');
    try {
      const next = await api.getNutritionDay(date, { aiInsight: true });
      setData((prev) => (prev ? { ...prev, insight: next.insight } : next));
    } catch {
      setInsightError('Could not enhance the nutrition insight. Try again.');
    } finally {
      setAiInsightLoading(false);
    }
  };

  const loadHistory = useCallback(async () => {
    const range = nutritionDashboardHistoryRange();
    setHistoryError('');
    try {
      setHistory(await api.getNutritionHistory({ start: range.start, end: range.end }));
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : 'Could not load weekly intake.');
    }
  }, []);

  const setView = (next: NutritionView) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'weekly') {
      params.set('view', 'weekly');
      setSearchParams(params);
      return;
    }
    params.delete('view');
    const base = dateParam ? `/food/${dateParam}` : '/food';
    const search = params.toString();
    navigate({ pathname: base, search: search ? `?${search}` : '' });
  };

  const weeks = useMemo(
    () => (history ? buildNutritionWeekBuckets(history.days, 8) : []),
    [history]
  );

  const weeklyCalorieTarget = useMemo(() => {
    if (data?.targets.caloriesKcal) return data.targets.caloriesKcal;
    const ws = weekStartMonday(date);
    const day = history?.days.find((d) => d.date >= ws && d.caloriesTarget > 0);
    return day?.caloriesTarget ?? null;
  }, [data?.targets.caloriesKcal, date, history?.days]);

  useEffect(() => {
    void loadDay();
  }, [loadDay]);

  useEffect(() => {
    if (view === 'weekly') void loadHistory();
  }, [loadHistory, view]);

  useEffect(() => {
    if (!data?.isToday) return;
    api.getFoodRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});
  }, [data?.isToday]);

  const log = async () => {
    if (!text.trim() || !data?.isToday || logInFlight.current) return;
    logInFlight.current = true;
    setLogging(true);
    setLogResult(null);
    try {
      const res = await api.logFood(text, mealType);
      const summary = `Logged ${Math.round(res.totals.caloriesBest)} kcal · ${res.totals.proteinBest}g protein · ${Math.round(res.totals.confidence * 100)}% confidence`;
      setLogResult([summary, ...(res.needsClarification ?? [])].join(' · '));
      setText('');
      await loadDay();
      void api.getFoodRecentExamples().then((recent) => setExamples(recent.examples)).catch(() => {});
    } catch (e) {
      setLogResult(`Error: ${e}`);
    } finally {
      setLogging(false);
      logInFlight.current = false;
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

  const tomorrow = addDays(date, 1);
  const todayDate = data?.todayDate ?? todayIso();
  const isWeekly = view === 'weekly';

  return (
    <div className="ui-page nut-page nut-page-ambient">
      <PageHeader
        eyebrow="Nutrition"
        title={isWeekly ? 'Weekly intake' : data ? formatDateLabel(data.date, data.isToday) : 'Daily intake'}
        subtitle={
          isWeekly ? (
            <>8-week calorie trends · protein hit rate · tap any day for meal detail</>
          ) : data && (
            <>
              {data.targets.caloriesKcal.toLocaleString()} kcal budget · {data.targets.proteinG}g protein target
              {data.targets.adjustmentReason ? ` · ${data.targets.adjustmentReason}` : ''}
            </>
          )
        }
        chips={
          isWeekly ? (
            <MetaChip tone="good">Last 8 weeks</MetaChip>
          ) : data && (
            <>
              <MetaChip tone={dayTypeTone(data.dayType)}>{dayTypeLabel(data.dayType)}</MetaChip>
              {data.totals.mealCount > 0 && (
                <MetaChip tone="neutral">{data.totals.mealCount} {data.totals.mealCount === 1 ? 'meal' : 'meals'} logged</MetaChip>
              )}
            </>
          )
        }
        actions={
          <div className="nut-header-actions">
            <NutritionViewTabs view={view} onChange={setView} />
            {!isWeekly && data && (
              <div className="ui-date-nav" role="group" aria-label="Change day">
                <button
                  type="button"
                  className="ui-btn ui-btn-sm ui-date-btn"
                  onClick={() => navigate(`/food/${addDays(date, -1)}`)}
                  aria-label="Previous day"
                >
                  ←
                </button>
                {!data.isToday && (
                  <button type="button" className="ui-btn ui-btn-sm ui-date-btn" onClick={() => navigate('/food')}>
                    Today
                  </button>
                )}
                <button
                  type="button"
                  className="ui-btn ui-btn-sm ui-date-btn"
                  onClick={() => navigate(tomorrow === todayDate ? '/food' : `/food/${tomorrow}`)}
                  disabled={data.isToday || tomorrow > todayDate}
                  aria-label="Next day"
                >
                  →
                </button>
              </div>
            )}
            <HeaderLink to="/food/history">History</HeaderLink>
            <Link to="/food#log-meal" className="ui-btn ui-btn-primary">Log a meal</Link>
          </div>
        }
      />

      {!isWeekly && error && <LoadError title={data ? 'Showing your last update' : 'Could not load Nutrition'} message={error} onRetry={loadDay} />}
      {isWeekly && historyError && <LoadError title="Could not load weekly intake" message={historyError} onRetry={loadHistory} />}
      {isWeekly && history ? (
        <>
          <div className="nut-top-bento">
            <NutritionHero weeks={weeks} weeklyCalorieTarget={weeklyCalorieTarget} />
          </div>
          <div className="nut-bento">
            <NutritionWeeklySection history={history} />
          </div>
        </>
      ) : !isWeekly && data ? (
        <DailyNutritionBody
          data={data}
          text={text}
          setText={setText}
          mealType={mealType}
          setMealType={setMealType}
          logging={logging}
          log={log}
          logResult={logResult}
          examples={examples}
          expandedMeals={expandedMeals}
          toggleMeal={toggleMeal}
          aiInsightLoading={aiInsightLoading}
          insightError={insightError}
          onLoadAiInsight={loadAiInsight}
        />
      ) : !(isWeekly ? historyError : error) ? (
        <div className="nut-skeleton" role="status"><span className="sr-only">Loading nutrition</span></div>
      ) : null}
    </div>
  );
}

function DailyNutritionBody({
  data,
  text,
  setText,
  mealType,
  setMealType,
  logging,
  log,
  logResult,
  examples,
  expandedMeals,
  toggleMeal,
  aiInsightLoading,
  insightError,
  onLoadAiInsight,
}: {
  data: NutritionDayResponse;
  text: string;
  setText: (v: string) => void;
  mealType: (typeof MEALS)[number];
  setMealType: (v: (typeof MEALS)[number]) => void;
  logging: boolean;
  log: () => Promise<void>;
  logResult: string | null;
  examples: string[];
  expandedMeals: Set<string>;
  toggleMeal: (id: string) => void;
  aiInsightLoading: boolean;
  insightError: string;
  onLoadAiInsight: () => Promise<void>;
}) {
  return (
    <>
      <section className="nut-hero">
        <div className="nut-hero-metrics">
          <NutHeroMetric
            label="Calories left"
            value={data.totals.caloriesRemaining}
            unit="kcal"
            sub={`${data.totals.caloriesEaten.toLocaleString()} of ${data.targets.caloriesKcal.toLocaleString()} eaten`}
            accent="cal"
          />
          <NutHeroMetric
            label="Protein left"
            value={data.totals.proteinRemaining}
            unit="g"
            sub={`${data.totals.proteinEaten}g of ${data.targets.proteinG}g eaten`}
            accent="protein"
          />
        </div>
        <div className={`nut-day-score nut-day-score-${data.dayScore.status}`}>
          <span className="nut-day-score-badge">{data.dayScore.label}</span>
          <p className="nut-day-score-summary">{data.dayScore.summary}</p>
        </div>
      </section>

      {data.isToday && (
        <Panel title="Log a meal" accent="coach" className="nut-panel-log log-anchor" id="log-meal" tabIndex={-1}>
          <div className="nut-log-meals segmented nut-segmented" role="group" aria-label="Meal type">
            {MEALS.map((m) => (
              <button
                key={m}
                type="button"
                className={`segment${mealType === m ? ' active' : ''}`}
                onClick={() => setMealType(m)}
                aria-pressed={mealType === m}
                disabled={logging}
              >
                {m}
              </button>
            ))}
          </div>
          <textarea
            className="nut-log-input input"
            rows={3}
            placeholder="e.g. Lunch: chicken rice bowl, greek yogurt"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Meal description"
            disabled={logging}
          />
          <div className="nut-log-actions">
            <button type="button" className="ui-btn ui-btn-primary" onClick={log} disabled={logging || !text.trim()}>
              {logging ? 'Logging…' : 'Log meal'}
            </button>
            <HeaderLink to="/chat">Log with Coach</HeaderLink>
          </div>
          {logResult && <p role="status" className={`nut-log-result${logResult.startsWith('Error') ? ' nut-log-result-error' : ''}`}>{logResult}</p>}
          {examples.length > 0 && (
            <div className="nut-log-examples">
              <span className="nut-log-examples-label">Recent examples</span>
              <div className="nut-example-chips">
                {examples.slice(0, 4).map((ex) => (
                  <button key={ex} type="button" className="nut-example-chip" onClick={() => setText(ex)} disabled={logging}>
                    {ex.length > 48 ? `${ex.slice(0, 48)}…` : ex}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}

      {insightError && <Alert tone="error">{insightError}</Alert>}
      {data.insight && (
        <section className={`nut-insight nut-insight-${data.insight.source}`}>
          <div className="nut-insight-head">
            <h2 className="nut-insight-title">{data.insight.headline}</h2>
            <span className="nut-insight-source">
              {data.insight.source === 'llm' ? 'AI coach' : 'Analysis'}
            </span>
          </div>
          <p className="nut-insight-summary">{data.insight.summary}</p>
          {data.insight.drivers.length > 0 && (
            <ul className="nut-insight-drivers">
              {data.insight.drivers.map((d, i) => (
                <li key={`${d.item}-${i}`}>
                  <strong>{d.item}</strong>
                  <span>
                    {d.meal} · {d.macro} · {d.detail}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="nut-insight-suggestion">{data.insight.suggestion}</p>
          {data.insight.source !== 'llm' && (
            <AiInsightCta
              loading={aiInsightLoading}
              onClick={() => void onLoadAiInsight()}
              label="Get AI nutrition analysis"
            />
          )}
        </section>
      )}

      <div className="nut-grid">
        <Panel title="Macros" accent="calories" className="nut-panel-macros">
          <div className="nut-macro-grid">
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

          <div className="nut-meta-chips">
            <span className="nut-meta-chip">
              Fat <strong>{data.totals.fatEaten}g</strong>
            </span>
            <span className="nut-meta-chip">
              Carbs <strong>{data.totals.carbsEaten}g</strong>
            </span>
            <span className="nut-meta-chip">
              Fiber <strong>{data.totals.fiberEaten}g</strong>
            </span>
            {data.totals.avgConfidence != null && (
              <span className="nut-meta-chip nut-meta-chip-muted">
                Avg confidence <strong>{Math.round(data.totals.avgConfidence * 100)}%</strong>
              </span>
            )}
          </div>

          {data.targets.calorieRangeMin != null && data.targets.calorieRangeMax != null && (
            <p className="nut-footnote">
              Calorie range {data.targets.calorieRangeMin}–{data.targets.calorieRangeMax} kcal
            </p>
          )}
        </Panel>

        <Panel title={`Meals · ${data.meals.length}`} className="nut-panel-meals">
          {data.meals.length > 0 ? (
            <ul className="nut-meal-list">
              {data.meals.map((meal) => {
                const open = expandedMeals.has(meal.id);
                return (
                  <li key={meal.id} className={`nut-meal-card${open ? ' nut-meal-card-open' : ''}`}>
                    <button type="button" className="nut-meal-head" onClick={() => toggleMeal(meal.id)}>
                      <div className="nut-meal-head-main">
                        <div className="nut-meal-head-top">
                          <span className="nut-meal-type">{mealTypeLabel(meal.mealType)}</span>
                          <time className="nut-meal-time" dateTime={meal.loggedAt}>
                            {formatTime(meal.loggedAt)}
                          </time>
                        </div>
                        <p className="nut-meal-summary">{meal.summary}</p>
                        <div className="nut-meal-macros-inline">
                          <span>{meal.calories} kcal</span>
                          <span>{meal.protein}g protein</span>
                          <span>{meal.fat}g fat</span>
                          <span>{meal.carbs}g carbs</span>
                        </div>
                      </div>
                      <span className="nut-meal-chevron" aria-hidden />
                    </button>

                    {open && (
                      <div className="nut-meal-detail">
                        <div className="nut-meal-meta">
                          <span>{Math.round(meal.confidence * 100)}% confidence</span>
                          <span>via {meal.source}</span>
                          {meal.caloriesMin > 0 && meal.caloriesMax > 0 && (
                            <span>
                              range {meal.caloriesMin}–{meal.caloriesMax} kcal
                            </span>
                          )}
                        </div>

                        {meal.assumptions.length > 0 && (
                          <p className="nut-meal-assumptions">
                            Assumptions: {meal.assumptions.join('; ')}
                          </p>
                        )}

                        {meal.items.length > 0 && (
                          <ul className="nut-item-list">
                            {meal.items.map((item) => (
                              <li key={item.id} className="nut-item-row">
                                <div className="nut-item-main">
                                  <strong>{item.displayName}</strong>
                                  <span>
                                    {item.quantityG}g · {item.prepState}
                                  </span>
                                </div>
                                <div className="nut-item-macros">
                                  <span className="nut-item-kcal">{item.calories} kcal</span>
                                  <span>P {item.protein}g</span>
                                  <span>F {item.fat}g</span>
                                  <span>C {item.carbs}g</span>
                                  <span className="nut-item-conf">{Math.round((item.confidence ?? 0) * 100)}%</span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="ui-empty ui-empty-compact">
              No meals logged yet.
              <Link to="/food#log-meal" className="ui-btn ui-empty-cta">Log a meal</Link>
            </div>
          )}
        </Panel>
      </div>

    </>
  );
}
