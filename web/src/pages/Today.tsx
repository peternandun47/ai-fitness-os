import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, TodayResponse } from '../lib/api';
import { TodayNutritionCard } from '../components/today/TodayNutritionCard';
import { TodayReadinessCard } from '../components/today/TodayReadinessCard';
import { TodayTrainingCard } from '../components/today/TodayTrainingCard';
import { TodayHero } from '../components/today/TodayHero';
import { TodayBrief } from '../components/today/TodayBrief';
import { TodayHeader } from '../components/today/TodayHeader';
import { TodaySkeleton } from '../components/TodaySkeleton';
import { resolveWhoopDayView } from '../lib/whoop-sleep';
import { Panel } from '../components/ui/Panel';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { TodayCoachBlock } from '../components/today/TodayCoachBlock';
import { EnergyBalanceBar } from '../components/today/EnergyBalanceBar';
import { CalorieBurnBreakdown } from '../components/today/CalorieBurnBreakdown';
import { IconFood, IconProgress, IconWorkout } from '../components/Icons';
import { underscoreToSpace } from '../lib/string-utils';

const LIVE_REFRESH_MS = 45_000;
const WHOOP_MIN_AGE_SEC = 40;
const STRAVA_MIN_AGE_SEC = 280;

export default function TodayPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [selectedWhoopDay, setSelectedWhoopDay] = useState<string | null>(null);

  const loadAiBrief = async () => {
    if (!data || briefLoading) return;
    setBriefLoading(true);
    setBriefError('');
    try {
      const briefPayload = await api.getTodayBrief(data.date);
      setData((prev) =>
        prev?.date === data.date
          ? {
              ...prev,
              coachBrief: briefPayload.coachBrief,
              athleteFacts: briefPayload.athleteFacts ?? prev.athleteFacts,
              athleteSnippets: briefPayload.athleteSnippets ?? prev.athleteSnippets,
            }
          : prev
      );
    } catch {
      setBriefError('Could not enhance the brief. Try again.');
    } finally {
      setBriefLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let refreshing = false;
    let lastSnapshot: TodayResponse | null = null;
    const update = (next: TodayResponse) => {
      lastSnapshot = next;
      setData((prev) => prev?.date === next.date && prev.coachBrief?.source === 'llm'
        ? { ...next, coachBrief: prev.coachBrief }
        : next);
      setError('');
    };

    const refresh = async (syncWearables = false) => {
      if (cancelled || refreshing || document.hidden) return;
      refreshing = true;
      try {
        if (syncWearables && lastSnapshot) {
          const tasks = [];
          if (lastSnapshot.wearable.whoopConnected) tasks.push(withTimeout(api.syncWhoopIfStale(WHOOP_MIN_AGE_SEC), 12_000));
          if (lastSnapshot.cardio?.connected) tasks.push(withTimeout(api.syncStravaIfStale(STRAVA_MIN_AGE_SEC), 12_000));
          if (tasks.length > 0) {
            setSyncing(true);
            await Promise.allSettled(tasks);
            if (cancelled) return;
          }
        }
        const next = await api.getToday({ brief: 'fast' });
        if (!cancelled) update(next);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not refresh your dashboard.');
      } finally {
        refreshing = false;
        if (!cancelled) setSyncing(false);
      }
    };

    let syncTimer: number | undefined;
    void refresh().then(() => {
      if (!cancelled && (lastSnapshot?.wearable.whoopConnected || lastSnapshot?.cardio?.connected)) {
        syncTimer = window.setTimeout(() => void refresh(true), 2_000);
      }
    });
    const interval = setInterval(() => refresh(), LIVE_REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) void refresh(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(syncTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [retry]);

  useEffect(() => {
    if (!data?.wearable.trend?.length || selectedWhoopDay == null) return;
    if (!data.wearable.trend.some((t) => t.date === selectedWhoopDay)) {
      setSelectedWhoopDay(null);
    }
  }, [data?.date, data?.wearable.trend, selectedWhoopDay]);

  const retryLoad = () => {
    setError('');
    setRetry((n) => n + 1);
  };
  if (error && !data) return <LoadError title="Could not load Today" message={error} onRetry={retryLoad} />;
  if (!data) return <TodaySkeleton />;

  const strainMax = data.whoopScales.strainMax;
  const syncLabel = data.wearable.whoopConnected && data.wearable.lastSyncAt
    ? 'WHOOP synced ' + formatSyncTime(data.wearable.lastSyncAt)
    : null;
  const whoopDayView = resolveWhoopDayView({
    todayDate: data.date,
    trend: data.wearable.trend,
    selectedDate: selectedWhoopDay,
    todaySleepStages: data.whoopDetail?.sleepStages,
    todayWorkouts: data.whoopDetail?.workouts,
  });
  const { activeDate: activeWhoopDay, sleepStages: selectedSleepStages, showSleepEmpty } =
    whoopDayView;
  const sleepDateLabel = (() => {
    const s = String(activeWhoopDay);
    return `${s.slice(5, 7)}/${s.slice(8, 10)}`;
  })();
  const footerSleepHours =
    whoopDayView.footerSleepHours ??
    (activeWhoopDay === data.date ? data.readiness.sleepHours ?? data.wearable.sleepHours ?? null : null);

  return (
    <div className="trn-page tod-page daily-page">
      <TodayHeader
        data={data}
        syncLabel={syncLabel}
        syncing={syncing}
      />
      {error && <LoadError title="Showing your last update" message={error} onRetry={retryLoad} />}
      <nav className="daily-actions" aria-label="Quick actions">
        <Link to="/chat" state={{ mealLogging: true }}><span className="daily-action-icon daily-action-food"><IconFood /></span><strong>Log a meal</strong><span className="daily-action-arrow" aria-hidden>↗</span></Link>
        <Link to="/workout#log-workout"><span className="daily-action-icon daily-action-training"><IconWorkout /></span><strong>Log a workout</strong><span className="daily-action-arrow" aria-hidden>↗</span></Link>
        <Link to="/progress"><span className="daily-action-icon daily-action-progress"><IconProgress /></span><strong>View progress</strong><span className="daily-action-arrow" aria-hidden>↗</span></Link>
      </nav>
      <TodayHero data={data} syncing={syncing} />

      <TodayBrief data={data} briefLoading={briefLoading} onLoadAiBrief={loadAiBrief} />
      {briefError && <Alert tone="error">{briefError}</Alert>}

      <section className="daily-overview" aria-labelledby="daily-overview-title">
        <h2 id="daily-overview-title">Today’s overview</h2>
        <div className="tod-tri-grid">
          <TodayNutritionCard nutrition={data.nutrition} />
          <TodayReadinessCard
            data={data}
            strainMax={strainMax}
            activeWhoopDay={activeWhoopDay}
            onSelectWhoopDay={setSelectedWhoopDay}
            selectedSleepStages={selectedSleepStages}
            showSleepEmpty={showSleepEmpty}
            sleepDateLabel={sleepDateLabel}
            footerSleepHours={footerSleepHours}
            syncing={syncing}
          />
          <TodayTrainingCard
            training={data.training}
            load={data.load}
            workoutRecommendation={data.recommendations.workout}
            strainMax={strainMax}
            whoopConnected={data.wearable.whoopConnected}
            stravaConnected={Boolean(data.cardio?.connected)}
            syncing={syncing}
          />
        </div>
      </section>

      <Panel title="Energy balance" className="daily-energy">
        <EnergyBalanceBar balance={data.energyBalance} burn={data.calorieBurn} />
        <CalorieBurnBreakdown burn={data.calorieBurn} energyBalance={data.energyBalance} />
      </Panel>

      <div className="tod-secondary-grid">
        <Panel title="Recovery plan" accent="coach" className="tod-secondary-coach">
          <TodayCoachBlock label="Cardio" text={data.recommendations.cardio} />
          <TodayCoachBlock label="Recovery" text={data.recommendations.recovery} />
        </Panel>

        {(data.activeInjuries.length > 0 || data.topSoreness.length > 0) && (
          <Panel
            title="Constraints"
            action="/chat"
            actionLabel="Tell coach"
            actionState={{ prefill: 'I want to check in about soreness or an injury. ' }}
            className="tod-secondary-constraints"
          >
            {data.activeInjuries.length > 0 && (
              <ul className="constraint-tags">
                {data.activeInjuries.map((i) => (
                  <li key={i.body_area} className="constraint-tag constraint-tag-injury">
                    {underscoreToSpace(i.body_area)} · {i.status}
                  </li>
                ))}
              </ul>
            )}
            {data.topSoreness.length > 0 && (
              <div className="soreness-row">
                {data.topSoreness.map(([mg, score]) => (
                  <div key={mg} className="soreness-pill">
                    <span>{underscoreToSpace(mg)}</span>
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

    </div>
  );
}

function formatSyncTime(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}
