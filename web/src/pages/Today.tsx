import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TodayResponse } from '../lib/api';
import { DashCard } from '../components/DashCard';
import { MacroBar } from '../components/MacroBar';
import { ProgressRing } from '../components/ProgressRing';
import { StatTile } from '../components/StatTile';
import { TodaySkeleton } from '../components/TodaySkeleton';

const LIVE_REFRESH_MS = 45_000;
const WHOOP_MIN_AGE_SEC = 40;
const STRAVA_MIN_AGE_SEC = 280;

export default function TodayPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      if (document.hidden) return;
      try {
        if (!cancelled) {
          setData(await api.getToday());
          setError('');
        }
        await Promise.all([
          withTimeout(api.syncWhoopIfStale(WHOOP_MIN_AGE_SEC), 12_000).catch(() => {}),
          withTimeout(api.syncStravaIfStale(STRAVA_MIN_AGE_SEC), 12_000).catch(() => {}),
        ]);
        if (!cancelled) setData(await api.getToday());
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    };

    void refresh();
    const interval = setInterval(() => refresh(), LIVE_REFRESH_MS);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <TodaySkeleton />;

  const strainMax = data.whoopScales.strainMax;
  const syncLabel = data.wearable.whoopConnected && data.wearable.lastSyncAt
    ? `Synced ${formatSyncTime(data.wearable.lastSyncAt)}`
    : null;

  return (
    <div className="today-dashboard">
      <header className="today-topbar">
        <div className="today-topbar-main">
          <p className="today-greeting">{data.greeting}</p>
          <h1 className="today-date">{formatDate(data.date)}</h1>
          <div className="today-meta">
            {data.user.phase && (
              <span className="today-meta-chip">{data.user.phase.replace(/_/g, ' ')}</span>
            )}
            <span className={`today-meta-chip today-meta-${data.dayType}`}>
              {data.dayType.replace(/_/g, ' ')}
            </span>
            <span className={`today-meta-chip today-meta-${data.recoveryBand}`}>
              {data.recoveryBand} recovery
            </span>
            {syncLabel && <span className="today-meta-chip today-meta-sync">{syncLabel}</span>}
          </div>
        </div>
        <div className="today-quick-actions">
          <Link to="/food" className="today-qa-btn">Log food</Link>
          <Link to="/workout" className="today-qa-btn">Log workout</Link>
          <Link to="/chat" className="today-qa-btn today-qa-primary">Coach</Link>
        </div>
      </header>

      <section className={`today-hero today-hero-${data.verdict}`}>
        <div className="today-hero-inner">
          <div className="today-hero-text">
            <VerdictBadge verdict={data.verdict} />
            <p className="today-headline">{data.headline}</p>
            {data.calorieAdjustmentReason && (
              <p className="today-subline">{data.calorieAdjustmentReason}</p>
            )}
            {data.insights.length > 0 && (
              <div className="today-insights">
                {data.insights.map((ins, i) => (
                  <span key={`${ins.type}-${i}`} className={`insight-chip insight-${ins.type}`}>
                    {ins.text}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="today-hero-rings">
            <ProgressRing
              label="Calories"
              current={data.nutrition.caloriesEaten}
              target={data.nutrition.caloriesTarget}
              unit="kcal"
              color="var(--metric-calories)"
              size="lg"
              centerMode="remaining"
              detail={`${data.nutrition.caloriesRemaining} left`}
            />
            <ProgressRing
              label="Protein"
              current={data.nutrition.proteinEaten}
              target={data.nutrition.proteinTarget}
              unit="g"
              color="var(--metric-protein)"
              size="lg"
              centerMode="remaining"
              detail={`${data.nutrition.proteinRemaining}g left`}
            />
            {data.readiness.whoopRecoveryPct != null ? (
              <ProgressRing
                label="Recovery"
                current={data.readiness.whoopRecoveryPct}
                target={100}
                unit="%"
                color="var(--metric-recovery)"
                size="lg"
                centerMode="current"
              />
            ) : data.load.strainToday != null ? (
              <ProgressRing
                label="Strain"
                current={data.load.strainToday}
                target={strainMax}
                unit=""
                color="var(--metric-strain)"
                size="lg"
                centerMode="current"
                detail={`of ${strainMax}`}
              />
            ) : null}
          </div>
        </div>
      </section>

      <div className="today-bento">
        <DashCard title="Nutrition" action="/food" actionLabel="Add meal" accent="calories" className="bento-nutrition">
          <MacroBar
            label="Calories"
            current={data.nutrition.caloriesEaten}
            target={data.nutrition.caloriesTarget}
            unit=" kcal"
            color="var(--metric-calories)"
            remaining={data.nutrition.caloriesRemaining}
          />
          <MacroBar
            label="Protein"
            current={data.nutrition.proteinEaten}
            target={data.nutrition.proteinTarget}
            unit="g"
            color="var(--metric-protein)"
            remaining={data.nutrition.proteinRemaining}
          />
          <div className="macro-secondary">
            <span>Fat <strong>{data.nutrition.fatEaten}g</strong></span>
            <span>Carbs <strong>{data.nutrition.carbsEaten}g</strong></span>
            <span>Target <strong>{data.targets.caloriesKcal}</strong> kcal</span>
          </div>
          {data.nutrition.meals.length > 0 ? (
            <ul className="meal-timeline">
              {data.nutrition.meals.map((m, i) => (
                <li key={i} className="meal-item">
                  <div className="meal-item-time">{formatMealTime(m.loggedAt)}</div>
                  <div className="meal-item-body">
                    <span className="meal-item-type">{m.mealType}</span>
                    <p className="meal-item-text">{m.summary ?? 'Logged meal'}</p>
                    <span className="meal-item-macros">{m.calories} kcal · {m.protein}g protein</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="dash-empty">
              <p>No meals logged yet today.</p>
              <Link to="/food" className="dash-empty-link">Log your first meal →</Link>
            </div>
          )}
        </DashCard>

        <DashCard title="Readiness" action="/recovery" actionLabel="Check-in" accent="recovery" className="bento-readiness">
          {!data.wearable.whoopConnected ? (
            <div className="dash-empty dash-empty-compact">
              <p>Connect WHOOP for recovery, sleep, HRV, and strain.</p>
              <Link to="/settings" className="dash-empty-link">Connect in settings →</Link>
            </div>
          ) : (
            <>
              <div className="stat-grid">
                <StatTile
                  label="Recovery"
                  value={fmt(data.wearable.recoveryScore)}
                  unit="%"
                  tone={recoveryTone(data.wearable.recoveryScore)}
                />
                <StatTile
                  label="Sleep"
                  value={fmt(data.wearable.sleepScore)}
                  unit="%"
                  tone="neutral"
                />
                <StatTile
                  label="HRV"
                  value={fmt(data.wearable.hrvMs)}
                  unit="ms"
                  hint={data.readiness.hrvVsBaselinePct != null ? `${data.readiness.hrvVsBaselinePct}% vs baseline` : undefined}
                />
                <StatTile
                  label="Resting HR"
                  value={fmt(data.wearable.restingHr)}
                  unit="bpm"
                />
              </div>
              {data.wearable.trend && data.wearable.trend.length > 1 && (
                <WhoopTrendChart trend={data.wearable.trend} maxRecovery={data.whoopScales.recoveryMax} />
              )}
              <div className="readiness-footer">
                {data.readiness.sleepHours != null && <span>Sleep {data.readiness.sleepHours}h</span>}
                {data.wearable.sleepHours != null && data.readiness.sleepHours == null && (
                  <span>Sleep {data.wearable.sleepHours}h</span>
                )}
                {data.readiness.manualEnergy != null && <span>Energy {data.readiness.manualEnergy}/10</span>}
                {data.weight.latestKg != null && (
                  <span>
                    {data.weight.latestKg} kg
                    {data.weight.trendKgPerWeek != null && (
                      <> · {data.weight.trendKgPerWeek > 0 ? '+' : ''}{data.weight.trendKgPerWeek}/wk</>
                    )}
                  </span>
                )}
              </div>
            </>
          )}
        </DashCard>

        <DashCard title="Training" action="/workout" actionLabel="Log session" accent="strain" className="bento-training">
          <div className="stat-grid stat-grid-4">
            <StatTile
              label="Strain"
              value={data.load.strainToday != null ? String(data.load.strainToday) : 'n/a'}
              hint={data.load.strain7dAvg != null ? `7d avg ${data.load.strain7dAvg}` : undefined}
              tone="warn"
            />
            <StatTile
              label="Hard days"
              value={String(data.load.weeklyHardDays)}
              hint={`of 7 · deduped load`}
            />
            <StatTile
              label="Cardio"
              value={String(data.load.weeklyCardioMinutes)}
              unit="min"
              hint={`${data.load.weeklyRunKm} km run · goal ${data.load.weeklyCardioGoalMinutes} min`}
            />
            <StatTile
              label="Active burn"
              value={data.load.activeCalories != null ? String(data.load.activeCalories) : 'n/a'}
              unit="kcal"
              hint={
                data.load.activeCalorieReference != null
                  ? `vs ~${data.load.activeCalorieReference} kcal expected`
                  : undefined
              }
            />
          </div>

          {data.training.todayWorkouts.length > 0 ? (
            <ul className="session-list">
              {data.training.todayWorkouts.map((w, i) => (
                <li key={i} className="session-item">
                  <div className="session-item-head">
                    <strong>{w.type}</strong>
                    <span>{w.volumeKg} kg · fatigue {w.fatigue}/10</span>
                  </div>
                  {w.topMuscles.length > 0 && (
                    <p className="session-item-sub">{w.topMuscles.join(' · ')}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="dash-empty dash-empty-compact">
              <p>
                No lifts logged today.
                {data.training.yesterdayType ? ` Yesterday was ${data.training.yesterdayType}.` : ''}
              </p>
            </div>
          )}

          <CoachBlock label="Training plan" text={data.recommendations.workout} />
        </DashCard>

        <DashCard title="Recovery plan" accent="recovery" className="bento-coach">
          <CoachBlock label="Cardio" text={data.recommendations.cardio} />
          <CoachBlock label="Recovery" text={data.recommendations.recovery} />

          {data.cardio?.connected && (
            <div className="strava-block">
              <div className="strava-block-head">
                <span className="strava-label">Strava</span>
                {data.cardio.lastSyncAt && (
                  <span className="strava-sync">{formatSyncTime(data.cardio.lastSyncAt)}</span>
                )}
              </div>
              {data.cardio.todaySessions && data.cardio.todaySessions.length > 0 ? (
                <ul className="session-list session-list-compact">
                  {data.cardio.todaySessions.map((s, i) => (
                    <li key={i} className="session-item session-item-compact">{s.summary}</li>
                  ))}
                </ul>
              ) : (
                <p className="strava-empty">No Strava sessions today.</p>
              )}
              {(data.cardio.overlapMinutesWithWhoop ?? 0) > 0 && (
                <p className="wearable-footnote">
                  {data.cardio.overlapMinutesWithWhoop} min overlaps WHOOP and is not double-counted.
                </p>
              )}
            </div>
          )}
        </DashCard>

        {(data.activeInjuries.length > 0 || data.topSoreness.length > 0) && (
          <DashCard title="Constraints" action="/recovery" actionLabel="Update" className="bento-constraints">
            {data.activeInjuries.length > 0 && (
              <ul className="constraint-tags">
                {data.activeInjuries.map((i) => (
                  <li key={i.body_area} className="constraint-tag constraint-tag-injury">
                    {i.body_area.replace(/_/g, ' ')} · {i.status}
                  </li>
                ))}
              </ul>
            )}
            {data.topSoreness.length > 0 && (
              <div className="soreness-row">
                {data.topSoreness.map(([mg, score]) => (
                  <div key={mg} className="soreness-pill">
                    <span>{mg.replace(/_/g, ' ')}</span>
                    <strong>{score}</strong>
                  </div>
                ))}
              </div>
            )}
          </DashCard>
        )}

        {data.chatSuggestions.length > 0 && (
          <DashCard title="Ask your coach" action="/chat" actionLabel="Open chat" className="bento-chat">
            <div className="coach-prompts">
              {data.chatSuggestions.map((q) => (
                <Link key={q} to="/chat" state={{ prefill: q }} className="coach-prompt">
                  {q}
                </Link>
              ))}
            </div>
          </DashCard>
        )}
      </div>
    </div>
  );
}

const VERDICT_LABELS: Record<string, string> = {
  allowed: 'Clear to train',
  allowed_with_limits: 'Train with limits',
  blocked: 'Activity blocked',
  rest_only: 'Rest only',
};

function VerdictBadge({ verdict }: { verdict: string }) {
  const label = VERDICT_LABELS[verdict] ?? verdict.replace(/_/g, ' ');
  return <span className={`verdict-badge verdict-${verdict}`}>{label}</span>;
}

function CoachBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="coach-block">
      <span className="coach-block-label">{label}</span>
      <p className="coach-block-text">{text}</p>
    </div>
  );
}

function WhoopTrendChart({
  trend,
  maxRecovery,
}: {
  trend: Array<{ date: string; recovery: number | null; strain: number | null }>;
  maxRecovery: number;
}) {
  const latestIdx = trend.length - 1;
  return (
    <div className="whoop-trend">
      <div className="whoop-trend-head">
        <span className="trend-label">7-day recovery</span>
        {trend[latestIdx]?.recovery != null && (
          <span className="trend-latest">{Math.round(trend[latestIdx].recovery!)}% today</span>
        )}
      </div>
      <div className="trend-bars">
        {trend.map((d, i) => {
          const h = d.recovery != null ? Math.round((d.recovery / maxRecovery) * 100) : 4;
          return (
            <div key={String(d.date)} className="trend-bar-wrap" title={`${String(d.date)}: ${d.recovery ?? 'n/a'}%`}>
              <div
                className={`trend-bar${i === latestIdx ? ' trend-bar-latest' : ''}`}
                style={{ height: `${Math.max(4, h)}%` }}
              />
              <span className="trend-day">{String(d.date).slice(5)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function fmt(value: number | null): string {
  if (value == null) return 'n/a';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function recoveryTone(score: number | null): 'neutral' | 'good' | 'warn' | 'danger' {
  if (score == null) return 'neutral';
  if (score >= 67) return 'good';
  if (score < 34) return 'danger';
  return 'warn';
}

function formatDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function formatMealTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatSyncTime(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}
