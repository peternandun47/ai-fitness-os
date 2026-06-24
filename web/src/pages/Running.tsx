import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { RunFeed } from '../components/running/RunFeed';
import { RunningCoachStrip } from '../components/running/RunningCoachStrip';
import { RunningHero } from '../components/running/RunningHero';
import { RunningInsightChips } from '../components/running/RunningInsightChips';
import { RunningPrsPanel } from '../components/running/RunningPrsPanel';
import { RunningVolumeChart } from '../components/running/RunningVolumeChart';
import { IconRun } from '../components/Icons';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
import { Alert } from '../components/ui/Alert';
import { Panel } from '../components/ui/Panel';

type RangeDays = 30 | 90 | 180;

export default function RunningPage() {
  const [rangeDays, setRangeDays] = useState<RangeDays>(90);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getRunning>> | null>(null);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getRunning({ days: rangeDays }));
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, [rangeDays]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api.syncStravaIfStale(300).catch(() => {});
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
        <PageHeader
          eyebrow="Running"
          title="Your runs"
          subtitle="Connect Strava or WHOOP to track week-over-week progression."
          actions={<HeaderLink to="/settings">Connect sources</HeaderLink>}
        />
        <section className="run-connect-hero">
          <div className="run-connect-icon" aria-hidden>
            <IconRun />
          </div>
          <h2 className="run-connect-title">Track progression, not just archives</h2>
          <p className="run-connect-copy">
            {data.configured
              ? 'Link Strava for pace and distance, or WHOOP for cardio sessions — weekly deltas, coach context, and a merged activity log.'
              : 'Strava is not configured on this server. WHOOP still works for cardio tracking; ask your admin to set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET for full Strava sync.'}
          </p>
          <Link to="/settings" className="ui-btn ui-btn-primary run-connect-cta">
            Connect in Settings
          </Link>
        </section>
      </div>
    );
  }

  const weekLabel = formatWeekOf(data.endDate);
  const sourceChips = (
    <>
      {data.stravaConnected && <MetaChip tone="good">Strava</MetaChip>}
      {data.whoopConnected && <MetaChip tone="good">WHOOP</MetaChip>}
      {syncLabel && <MetaChip tone="sync">{syncLabel}</MetaChip>}
    </>
  );

  return (
    <div className="ui-page run-page run-page-ambient">
      <PageHeader
        eyebrow="Running"
        title="Week-over-week"
        subtitle={weekLabel}
        chips={sourceChips}
        actions={
          <>
            {data.stravaConnected && (
              <button type="button" className="ui-btn" onClick={() => void sync()} disabled={syncing}>
                {syncing ? 'Syncing…' : 'Sync Strava'}
              </button>
            )}
            <HeaderLink to="/workout">Training</HeaderLink>
          </>
        }
      />

      <RunningHero data={data} />

      {data.progressChips.length > 0 && <RunningInsightChips chips={data.progressChips} />}

      {data.coach && <RunningCoachStrip coach={data.coach} />}

      <div className="run-bento">
        <Panel title="8-week volume" className="run-bento-chart">
          <RunningVolumeChart
            weeks={data.weeklyVolume}
            fourWeekAvgDistanceKm={data.fourWeekAvgDistanceKm}
          />
        </Panel>

        {data.hasRunData && (
          <RunningPrsPanel prs={data.prs} rangeLabel="Best in the last 180 days" />
        )}

        {data.stravaTotals && (
          <details className="run-more-stats run-bento-totals">
            <summary className="run-more-stats-summary">More stats (Strava totals)</summary>
            <div className="run-totals-stack">
              <StravaTotalCard label="Last 4 weeks" totals={data.stravaTotals.recent4w} featured />
              <StravaTotalCard label="Year to date" totals={data.stravaTotals.ytd} />
              <StravaTotalCard label="All time" totals={data.stravaTotals.allTime} />
            </div>
          </details>
        )}
      </div>

      <section className="ui-panel run-bento-feed">
        <div className="ui-panel-head run-feed-head">
          <h2 className="ui-panel-title">Recent runs</h2>
          <div className="run-hero-range" role="group" aria-label="Activity log range">
            {([30, 90, 180] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`run-range-btn${rangeDays === d ? ' run-range-btn-active' : ''}`}
                onClick={() => setRangeDays(d)}
                aria-pressed={rangeDays === d}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
        <div className="ui-panel-body">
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
                ? 'Head out — Strava will pick them up on your next sync.'
                : 'WHOOP cardio sessions will appear here after your next sync.'}
            </span>
          </div>
        )}
        </div>
      </section>
    </div>
  );
}

function StravaTotalCard({
  label,
  totals,
  featured,
}: {
  label: string;
  totals: { count: number; distanceKm: number; movingMin: number; elevationM: number };
  featured?: boolean;
}) {
  const hours = Math.floor(totals.movingMin / 60);
  const mins = totals.movingMin % 60;
  const timeLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return (
    <div className={`run-total-card${featured ? ' run-total-card-featured' : ''}`}>
      <span className="run-total-label">{label}</span>
      <span className="run-total-value">
        {totals.distanceKm}
        <small>km</small>
      </span>
      <div className="run-total-meta">
        <span>{totals.count} runs</span>
        <span>{timeLabel}</span>
        {totals.elevationM > 0 && <span>{totals.elevationM} m</span>}
      </div>
    </div>
  );
}

function RunningSkeleton() {
  return (
    <div className="ui-page run-page run-page-ambient">
      <div className="run-skeleton run-skeleton-head" />
      <div className="run-skeleton run-skeleton-hero" />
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

function formatWeekOf(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  return `Week of ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}
