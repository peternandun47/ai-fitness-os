import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TodayActivity, TodayResponse } from '../lib/api';
import { MacroBar } from '../components/MacroBar';
import { StatTile } from '../components/StatTile';
import { TodaySkeleton } from '../components/TodaySkeleton';
import { TodayHero } from '../components/today/TodayHero';
import { TodayBrief } from '../components/today/TodayBrief';
import { WhoopWeekChart } from '../components/today/WhoopWeekChart';
import { SleepStagesBar } from '../components/today/SleepStagesBar';
import { resolveWhoopDayView } from '../lib/whoop-sleep';
import { formatDecimal, formatStrain, toNum } from '../lib/format';
import { Panel } from '../components/ui/Panel';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
const LIVE_REFRESH_MS = 45_000;
const WHOOP_MIN_AGE_SEC = 40;
const STRAVA_MIN_AGE_SEC = 280;

export default function TodayPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState('');
  const [selectedWhoopDay, setSelectedWhoopDay] = useState<string | null>(null);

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

  useEffect(() => {
    if (!data?.wearable.trend?.length || selectedWhoopDay == null) return;
    if (!data.wearable.trend.some((t) => t.date === selectedWhoopDay)) {
      setSelectedWhoopDay(null);
    }
  }, [data?.date, data?.wearable.trend, selectedWhoopDay]);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <TodaySkeleton />;

  const strainMax = data.whoopScales.strainMax;
  const syncLabel = data.wearable.whoopConnected && data.wearable.lastSyncAt
    ? `Synced ${formatSyncTime(data.wearable.lastSyncAt)}`
    : null;
  const whoopDayView = resolveWhoopDayView({
    todayDate: data.date,
    trend: data.wearable.trend,
    selectedDate: selectedWhoopDay,
    todaySleepStages: data.whoopDetail?.sleepStages,
    todayWorkouts: data.whoopDetail?.workouts,
  });
  const { activeDate: activeWhoopDay, sleepStages: selectedSleepStages, workouts: selectedWhoopWorkouts, showSleepEmpty } =
    whoopDayView;
  const sleepDateLabel = String(activeWhoopDay).slice(5).replace('-', '/');
  const footerSleepHours =
    whoopDayView.footerSleepHours ??
    data.readiness.sleepHours ??
    data.wearable.sleepHours ??
    null;

  return (
    <div className="trn-page tod-page hero-page-ambient">
      <PageHeader
        eyebrow={data.greeting}
        title={formatDate(data.date)}
        chips={
          <>
            {data.user.phase && (
              <MetaChip>{data.user.phase.replace(/_/g, ' ')}</MetaChip>
            )}
            <MetaChip tone={data.dayType === 'leg' ? 'leg' : 'neutral'}>
              {data.dayType.replace(/_/g, ' ')}
            </MetaChip>
            <MetaChip tone={recoveryChipTone(data.recoveryBand)}>
              {data.recoveryBand} recovery
            </MetaChip>
            {data.load.strainToday != null && (
              <MetaChip tone={strainChipTone(data.load.strainToday, strainMax)}>
                {formatStrain(data.load.strainToday)} strain
              </MetaChip>
            )}
            {syncLabel && <MetaChip tone="sync">{syncLabel}</MetaChip>}
          </>
        }
        actions={
          <>
            <HeaderLink to="/food">Log food</HeaderLink>
            <HeaderLink to="/workout">Log workout</HeaderLink>
            <HeaderLink to="/chat" primary>Coach</HeaderLink>
          </>
        }
      />

      <div className="tod-above-fold">
        <TodayHero
          verdict={data.verdict}
          headline={data.coachBrief?.headline ?? data.headline}
          energyBalance={data.energyBalance}
          nutrition={data.nutrition}
          readiness={data.readiness}
          recoveryScore={data.wearable.recoveryScore}
          strainToday={data.load.strainToday}
          strainScore={data.wearable.strainScore}
          strainMax={strainMax}
          whoopConnected={data.wearable.whoopConnected}
        />
      </div>

      <div className="tod-bleed">
        <div className="tod-tri-grid">
          <Panel title="Nutrition" action="/food" actionLabel="View all" accent="calories" className="tod-tri-nutrition">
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
            <>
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
              <Link to="/food/history" className="ui-inline-link">Nutrition history →</Link>
            </>
          ) : (
            <div className="ui-empty">
              <p>No meals logged yet today.</p>
              <Link to="/food" className="ui-inline-link ui-empty-cta">Log your first meal →</Link>
            </div>
          )}
        </Panel>

        <Panel title="Readiness" accent="recovery" className="tod-tri-readiness">
          {!data.wearable.whoopConnected ? (
            <div className="ui-empty ui-empty-compact">
              <p>Connect WHOOP for recovery, sleep, HRV, and strain.</p>
              <Link to="/settings" className="ui-inline-link ui-empty-cta">Connect in settings →</Link>
            </div>
          ) : (
            <>
              <div className="readiness-activity-pair">
                <StatTile
                  label="Recovery"
                  value={fmt(data.wearable.recoveryScore ?? data.readiness.whoopRecoveryPct)}
                  unit="%"
                  tone={recoveryTone(data.wearable.recoveryScore ?? data.readiness.whoopRecoveryPct)}
                />
                <StatTile
                  label="Strain"
                  value={data.load.strainToday != null ? formatStrain(data.load.strainToday) : 'n/a'}
                  unit={data.load.strainToday != null ? `/ ${strainMax}` : undefined}
                  tone={strainTone(data.load.strainToday, strainMax)}
                  hint={strainHint(data)}
                />
              </div>
              <div className="stat-grid stat-grid-2">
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
                {data.load.activeCalories != null && (
                  <StatTile
                    label="Active burn"
                    value={String(Math.round(data.load.activeCalories))}
                    unit="kcal"
                    hint="WHOOP activity"
                  />
                )}
              </div>
              {data.wearable.trend && data.wearable.trend.length > 1 && (
                <WhoopWeekChart
                  trend={data.wearable.trend}
                  maxRecovery={data.whoopScales.recoveryMax}
                  strainMax={strainMax}
                  selectedDate={activeWhoopDay}
                  onSelectDate={setSelectedWhoopDay}
                />
              )}
              {selectedSleepStages ? (
                <SleepStagesBar stages={selectedSleepStages} dateLabel={sleepDateLabel} />
              ) : showSleepEmpty ? (
                <p className="tod-sleep-empty">No WHOOP sleep data for {sleepDateLabel}</p>
              ) : null}
              {selectedWhoopWorkouts.length > 0 && (
                <ul className="session-list session-list-compact">
                  {selectedWhoopWorkouts.map((w, i) => (
                    <li key={i} className="session-item session-item-compact">
                      {w.type.replace(/_/g, ' ')} · {w.durationMin} min
                      {w.strain != null ? ` · strain ${formatStrain(w.strain)}` : ''}
                      {w.avgHr != null ? ` · ${Math.round(w.avgHr)} bpm` : ''}
                    </li>
                  ))}
                </ul>
              )}
              <div className="readiness-footer">
                {footerSleepHours != null && (
                  <span>
                    Sleep {footerSleepHours}h
                    {activeWhoopDay !== data.date ? ` · ${sleepDateLabel}` : ''}
                  </span>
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
        </Panel>

        <Panel title="Training" action="/workout" actionLabel="Log session" accent="strain" className="tod-tri-training">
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
              hint={`of 7, deduped load`}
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

          {data.training.todayActivities.length > 0 ? (
            <ul className="session-list">
              {data.training.todayActivities.map((a) => (
                <ActivityRow key={a.id} activity={a} />
              ))}
            </ul>
          ) : data.training.yesterdayActivities.length > 0 ? (
            <>
              <p className="tod-activity-day-label">Yesterday</p>
              <ul className="session-list">
                {data.training.yesterdayActivities.map((a) => (
                  <ActivityRow key={a.id} activity={a} />
                ))}
              </ul>
            </>
          ) : (
            <div className="ui-empty ui-empty-compact">
              <p>
                No recent activities.
                {data.wearable.whoopConnected || data.cardio?.connected
                  ? ' Wearables are connected. Sync if you trained recently.'
                  : ' Log a session or connect WHOOP / Strava in Settings.'}
              </p>
            </div>
          )}

          <CoachBlock label="Training plan" text={data.recommendations.workout} />
        </Panel>
        </div>
      </div>

      <div className="tod-secondary-grid">
        <Panel title="Recovery plan" accent="coach" className="tod-secondary-coach">
          <CoachBlock label="Cardio" text={data.recommendations.cardio} />
          <CoachBlock label="Recovery" text={data.recommendations.recovery} />
        </Panel>

        {(data.activeInjuries.length > 0 || data.topSoreness.length > 0) && (
          <Panel
            title="Constraints"
            action="/chat"
            actionLabel="Tell coach"
            actionState={{ prefill: 'Quads are pretty sore today, about 6/10' }}
            className="tod-secondary-constraints"
          >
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
          </Panel>
        )}

        {data.chatSuggestions.length > 0 && (
          <Panel title="Ask your coach" action="/chat" actionLabel="Open chat" accent="coach" className="tod-secondary-chat">
            <div className="coach-prompts">
              {data.chatSuggestions.map((q) => (
                <Link key={q} to="/chat" state={{ prefill: q }} className="coach-prompt">
                  {q}
                </Link>
              ))}
            </div>
          </Panel>
        )}
      </div>

      <TodayBrief data={data} />
    </div>
  );
}

function CoachBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="coach-block">
      <span className="coach-block-label">{label}</span>
      <p className="coach-block-text">{text}</p>
    </div>
  );
}

function recoveryChipTone(band: string): 'good' | 'moderate' | 'poor' | 'neutral' {
  if (band === 'good') return 'good';
  if (band === 'moderate') return 'moderate';
  if (band === 'poor') return 'poor';
  return 'neutral';
}

function strainChipTone(strain: unknown, max: number): 'good' | 'moderate' | 'poor' | 'neutral' {
  const key = strainToneKey(strain, max);
  if (key === 'high') return 'poor';
  if (key === 'moderate') return 'moderate';
  return 'good';
}

function fmt(value: unknown): string {
  return formatDecimal(value);
}

function recoveryTone(score: unknown): 'neutral' | 'good' | 'warn' | 'danger' {
  const n = toNum(score);
  if (n == null) return 'neutral';
  if (n >= 67) return 'good';
  if (n < 34) return 'danger';
  return 'warn';
}

function strainTone(strain: unknown, max: number): 'neutral' | 'good' | 'warn' | 'danger' {
  const n = toNum(strain);
  if (n == null) return 'neutral';
  const ratio = n / max;
  if (ratio >= 0.85) return 'warn';
  if (ratio >= 0.55) return 'neutral';
  return 'good';
}

function strainToneKey(strain: unknown, max: number): string {
  const n = toNum(strain);
  if (n == null) return 'low';
  const ratio = n / max;
  if (ratio >= 0.85) return 'high';
  if (ratio >= 0.55) return 'moderate';
  return 'low';
}

function ActivityRow({ activity: a }: { activity: TodayActivity }) {
  return (
    <li className="session-item">
      <div className="session-item-head">
        <strong>{a.title}</strong>
        {a.meta && <span>{a.meta}</span>}
      </div>
      <p className="session-item-sub">{a.detail}</p>
      {a.sources.length > 0 && (
        <div className="activity-sources">
          {a.sources.map((s) => (
            <span key={s} className={`activity-source activity-source-${s}`}>
              {s === 'logged' ? 'Logged' : s === 'whoop' ? 'WHOOP' : 'Strava'}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

function strainHint(data: TodayResponse): string | undefined {
  const parts: string[] = [];
  if (data.load.strain7dAvg != null) parts.push(`7d avg ${formatStrain(data.load.strain7dAvg)}`);
  if (data.load.activeCalories != null) parts.push(`${Math.round(data.load.activeCalories)} active kcal`);
  return parts.length ? parts.join(' · ') : undefined;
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
