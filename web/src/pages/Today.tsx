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
import { TodayCoachBlock } from '../components/today/TodayCoachBlock';
import { underscoreToSpace } from '../lib/string-utils';

const LIVE_REFRESH_MS = 45_000;
const WHOOP_MIN_AGE_SEC = 40;
const STRAVA_MIN_AGE_SEC = 280;

export default function TodayPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState('');
  const [briefLoading, setBriefLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectedWhoopDay, setSelectedWhoopDay] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadBrief = async (date?: string) => {
      setBriefLoading(true);
      try {
        const briefPayload = await api.getTodayBrief(date);
        if (!cancelled) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  coachBrief: briefPayload.coachBrief,
                  athleteFacts: briefPayload.athleteFacts ?? prev.athleteFacts,
                  athleteSnippets: briefPayload.athleteSnippets ?? prev.athleteSnippets,
                }
              : prev
          );
        }
      } catch {
        // Keep rules-based brief from the fast payload.
      } finally {
        if (!cancelled) setBriefLoading(false);
      }
    };

    const syncWearables = async (date?: string) => {
      setSyncing(true);
      try {
        await Promise.all([
          withTimeout(api.syncWhoopIfStale(WHOOP_MIN_AGE_SEC), 12_000).catch(() => {}),
          withTimeout(api.syncStravaIfStale(STRAVA_MIN_AGE_SEC), 12_000).catch(() => {}),
        ]);
        if (!cancelled) {
          setData(await api.getToday({ date, brief: 'fast' }));
        }
      } finally {
        if (!cancelled) setSyncing(false);
      }
    };

    const refresh = async (opts?: { loadBrief?: boolean; syncWearables?: boolean }) => {
      if (document.hidden) return;
      try {
        const next = await api.getToday({ brief: 'fast' });
        if (cancelled) return;
        setData(next);
        setError('');
        if (opts?.loadBrief) void loadBrief(next.date);
        if (opts?.syncWearables) void syncWearables(next.date);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    };

    void refresh({ loadBrief: true });
    const syncTimer = window.setTimeout(() => {
      if (!cancelled) void syncWearables();
    }, 2_000);
    const interval = setInterval(() => refresh(), LIVE_REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) void refresh({ syncWearables: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(syncTimer);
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

  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return <TodaySkeleton />;

  const strainMax = data.whoopScales.strainMax;
  const syncLabel = data.wearable.whoopConnected && data.wearable.lastSyncAt
    ? formatSyncTime(data.wearable.lastSyncAt)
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
    data.readiness.sleepHours ??
    data.wearable.sleepHours ??
    null;

  return (
    <div className="trn-page tod-page hero-page-ambient">
      <TodayHeader
        data={data}
        syncLabel={syncLabel}
        strainMax={strainMax}
        syncing={syncing}
      />

      <div className="tod-above-fold">
        <TodayHero
          verdict={data.verdict}
          headline={data.coachBrief?.heroSummary ?? data.coachBrief?.headline ?? data.headline}
          energyBalance={data.energyBalance}
          calorieBurn={data.calorieBurn}
          nutrition={data.nutrition}
          readiness={data.readiness}
          recoveryScore={data.wearable.recoveryScore}
          strainToday={data.load.strainToday}
          strainScore={data.wearable.strainScore}
          strainMax={strainMax}
          whoopConnected={data.wearable.whoopConnected}
          briefLoading={briefLoading}
          syncing={syncing}
        />
      </div>

      <div className="tod-bleed">
        <div className="tod-tri-grid">
          <TodayNutritionCard nutrition={data.nutrition} calorieTarget={data.targets.caloriesKcal} />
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
      </div>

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
            actionState={{ prefill: 'Quads are pretty sore today, about 6/10' }}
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

      <TodayBrief data={data} briefLoading={briefLoading} />
    </div>
  );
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
