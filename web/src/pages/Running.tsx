import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { RunFeed } from '../components/running/RunFeed';
import { RunningHeader } from '../components/running/RunningHeader';
import { RunningCoachCard, coachChatPrefill } from '../components/running/RunningCoachStrip';
import { RunningHero } from '../components/running/RunningHero';
import { RunningPrsPanel } from '../components/running/RunningPrsPanel';
import { RunningStatsPanel } from '../components/running/RunningStatsPanel';
import { RunningWeeklySection } from '../components/running/RunningWeeklySection';
import { IconRun } from '../components/Icons';
import { HeaderLink } from '../components/ui/PageHeader';
import { Alert } from '../components/ui/Alert';
import { Panel } from '../components/ui/Panel';

type RangeDays = 30 | 90 | 180;

export default function RunningPage() {
  const [rangeDays, setRangeDays] = useState<RangeDays>(90);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getRunning>> | null>(null);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [narrativesLoading, setNarrativesLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getRunning({ days: rangeDays }));
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, [rangeDays]);

  const loadStravaTotals = useCallback(async () => {
    try {
      const enriched = await api.getRunning({ days: rangeDays, stravaTotals: true });
      setData((prev) => (prev ? { ...prev, stravaTotals: enriched.stravaTotals } : enriched));
    } catch {
      // Keep fast payload.
    }
  }, [rangeDays]);

  const loadNarratives = useCallback(async () => {
    setNarrativesLoading(true);
    try {
      const enriched = await api.getRunning({ days: rangeDays, narratives: true });
      setData((prev) => (prev ? { ...prev, insights: enriched.insights } : enriched));
    } catch {
      // Keep rules-based narratives.
    } finally {
      setNarrativesLoading(false);
    }
  }, [rangeDays]);

  useEffect(() => {
    let cancelled = false;
    void load().then(() => {
      if (!cancelled) void loadStravaTotals();
    });
    return () => {
      cancelled = true;
    };
  }, [load, loadStravaTotals]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void api.syncStravaIfStale(300).catch(() => {});
    }, 3_000);
    return () => clearTimeout(timer);
  }, []);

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

  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return <RunningSkeleton />;

  const syncLabel = data.lastSyncAt ? `Synced ${formatSyncAge(data.lastSyncAt)}` : null;

  if (!data.connected) {
    return (
      <div className="ui-page run-page">
        <header className="ui-header">
          <div className="ui-header-main">
            <p className="ui-eyebrow">Running</p>
            <h1 className="ui-title">Your runs</h1>
            <p className="ui-subtitle">Connect Strava or WHOOP to track week-over-week progression.</p>
          </div>
          <div className="ui-actions">
            <HeaderLink to="/settings">Connect sources</HeaderLink>
          </div>
        </header>
        <section className="run-connect-hero">
          <div className="run-connect-icon" aria-hidden>
            <IconRun />
          </div>
          <h2 className="run-connect-title">Track progression, not just archives</h2>
          <p className="run-connect-copy">
            {data.configured
              ? 'Link Strava for pace and distance, or WHOOP for cardio sessions for weekly deltas, coach context, and a merged activity log.'
              : 'Strava is not configured on this server. WHOOP still works for cardio tracking; ask your admin to set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET for full Strava sync.'}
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
        onRangeChange={setRangeDays}
        syncing={syncing}
        onSync={() => void sync()}
        syncLabel={syncLabel}
      />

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
