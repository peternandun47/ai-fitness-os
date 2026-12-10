import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { RunFeed } from '../components/running/RunFeed';
import { RunningHeader } from '../components/running/RunningHeader';
import { RunningCoachCard, coachChatPrefill } from '../components/running/RunningCoachStrip';
import { RunningHero } from '../components/running/RunningHero';
import { RunningPrsPanel } from '../components/running/RunningPrsPanel';
import { RunningStatsPanel } from '../components/running/RunningStatsPanel';
import { RunningWeeklySection } from '../components/running/RunningWeeklySection';
import { IconRun } from '../components/Icons';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { Panel } from '../components/ui/Panel';

type RangeDays = 30 | 90 | 180;

export default function RunningPage() {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get('days'));
  const rangeDays: RangeDays = requested === 30 || requested === 180 ? requested : 90;
  return <RunningRange key={rangeDays} rangeDays={rangeDays} onRangeChange={(days) => {
    const next = new URLSearchParams(params);
    if (days === 90) next.delete('days');
    else next.set('days', String(days));
    setParams(next);
  }} />;
}

function RunningRange({ rangeDays, onRangeChange }: {
  rangeDays: RangeDays;
  onRangeChange: (days: RangeDays) => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getRunning>> | null>(null);
  const [error, setError] = useState('');
  const [narrativeError, setNarrativeError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [narrativesLoading, setNarrativesLoading] = useState(false);

  const loadStravaTotals = useCallback(async () => {
    try {
      const enriched = await api.getRunning({ days: rangeDays, stravaTotals: true });
      setData((prev) => (prev ? { ...prev, stravaTotals: enriched.stravaTotals } : enriched));
    } catch {
      // Keep fast payload.
    }
  }, [rangeDays]);

  const load = useCallback(async () => {
    setError('');
    try {
      const next = await api.getRunning({ days: rangeDays });
      setData(next);
      if (next.stravaConnected) void loadStravaTotals();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Running.');
    }
  }, [loadStravaTotals, rangeDays]);

  const loadNarratives = useCallback(async () => {
    setNarrativesLoading(true);
    setNarrativeError('');
    try {
      const enriched = await api.getRunning({ days: rangeDays, narratives: true });
      setData((prev) => (prev ? { ...prev, insights: enriched.insights } : enriched));
    } catch {
      setNarrativeError('Could not enhance the running insights. Try again.');
    } finally {
      setNarrativesLoading(false);
    }
  }, [rangeDays]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!data?.stravaConnected) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await api.syncStravaIfStale(300).catch(() => null);
      if (!cancelled && result?.synced) void load();
    }, 3_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [data?.stravaConnected, load]);

  const sync = async () => {
    setSyncing(true);
    try {
      await api.syncStrava();
      await load();
    } catch (e) {
      setError(String(e));
    } finally {
      setSyncing(false);
    }
  };

  if (error && !data) return <LoadError title="Could not load Running" message={error} onRetry={load} />;
  if (!data) return <RunningSkeleton />;

  const syncLabel = data.lastSyncAt ? formatSyncAge(data.lastSyncAt) : null;

  if (!data.connected) {
    return (
      <div className="ui-page run-page">
        <header className="ui-header">
          <div className="ui-header-main">
            <p className="ui-eyebrow">Running</p>
            <h1 className="ui-title">Your runs</h1>
            <p className="ui-subtitle">Weekly distance, pace, and activity history.</p>
          </div>
        </header>
        <section className="run-connect-hero">
          <div className="run-connect-icon" aria-hidden>
            <IconRun />
          </div>
          <h2 className="run-connect-title">Connect an activity source</h2>
          <p className="run-connect-copy">
            {data.configured
              ? 'Link Strava for pace and distance, or WHOOP for cardio sessions for weekly deltas, coach context, and a merged activity log.'
              : 'WHOOP can sync your cardio sessions. This server needs Strava configuration to sync distance and pace from Strava.'}
          </p>
          <Link to="/settings" className="ui-btn ui-btn-primary run-connect-cta">
            Connect in Settings
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="ui-page run-page run-page-ambient">
      <RunningHeader
        data={data}
        rangeDays={rangeDays}
        onRangeChange={onRangeChange}
        syncing={syncing}
        onSync={() => void sync()}
        syncLabel={syncLabel}
      />
      {error && <LoadError title="Showing your last update" message={error} onRetry={load} />}

      <div className={`run-top-bento${data.coach ? '' : ' run-top-bento-solo'}`}>
        <RunningHero data={data} />
        {data.coach && (
          <Panel
            title="Coach"
            accent="coach"
            className="run-bento-coach"
            action="/chat"
            actionLabel="Ask coach →"
            actionState={{ prefill: coachChatPrefill(data.coach) }}
          >
            <RunningCoachCard coach={data.coach} minutesGoalNote={data.weeklyTarget.minutesGoalNote} />
          </Panel>
        )}
      </div>

      <div className="run-bento">
        {narrativeError && <Alert tone="error">{narrativeError}</Alert>}
        <RunningWeeklySection
          data={data}
          narrativesLoading={narrativesLoading}
          onLoadNarratives={() => void loadNarratives()}
        />

        {data.hasRunData && <RunningPrsPanel prs={data.prs} />}

        {data.hasRunData && (
          <RunningStatsPanel runs={data.runs} rangeDays={data.rangeDays} stravaTotals={data.stravaTotals} />
        )}
      </div>

      <details className="run-feed-panel run-bento-feed">
        <summary className="run-feed-panel-summary">
          <span className="run-feed-panel-summary-main">
            <span className="run-feed-chevron" aria-hidden />
            <span className="run-feed-panel-title">Activity log · last {rangeDays} days</span>
          </span>
          <span className="run-feed-panel-meta">
            {data.runs.length > 0
              ? `${data.runs.length} activit${data.runs.length === 1 ? 'y' : 'ies'}`
              : 'No activities'}
          </span>
        </summary>
        <div className="run-feed-panel-body">
          {data.runs.length > 0 ? (
            <RunFeed runs={data.runs} />
          ) : (
            <div className="run-empty-feed">
              <div className="run-empty-icon" aria-hidden>
                <IconRun />
              </div>
              <p>No runs in the last {data.rangeDays} days.</p>
              <span className="run-empty-hint">
                {data.stravaConnected
                  ? 'Head out. Strava will pick them up on your next sync.'
                  : 'WHOOP cardio sessions will appear here after your next sync.'}
              </span>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

function RunningSkeleton() {
  return (
    <div className="ui-page run-page run-page-ambient">
      <div className="run-skeleton run-skeleton-head" />
      <div className="run-top-bento">
        <div className="run-skeleton run-skeleton-hero" />
        <div className="run-skeleton run-skeleton-coach" />
      </div>
      <div className="run-skeleton run-skeleton-bento" />
      <div className="run-skeleton run-skeleton-feed" />
    </div>
  );
}

function formatSyncAge(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
