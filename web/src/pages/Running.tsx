import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { RunFeed } from '../components/running/RunFeed';
import { RunningHero } from '../components/running/RunningHero';
import { RunningVolumeChart } from '../components/running/RunningVolumeChart';
import { formatPace } from '../components/training/utils';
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
          subtitle="Connect Strava to import pace, distance, HR, elevation, and weekly volume."
          actions={<HeaderLink to="/settings">Connect Strava</HeaderLink>}
        />
        <section className="run-connect-hero">
          <div className="run-connect-icon" aria-hidden>
            <IconRun />
          </div>
          <h2 className="run-connect-title">Strava powers your running dashboard</h2>
          <p className="run-connect-copy">
            {data.configured
              ? 'Link Strava to pull live runs — weekly volume, personal records, pace trends, and a full activity log.'
              : 'Strava is not configured on this server. Ask your admin to set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET.'}
          </p>
          {data.configured && (
            <Link to="/settings" className="ui-btn ui-btn-primary run-connect-cta">
              Connect in Settings
            </Link>
          )}
        </section>
      </div>
    );
  }

  const period = data.period;

  return (
    <div className="ui-page run-page run-page-ambient">
      <PageHeader
        eyebrow="Running"
        title="Your runs"
        subtitle="Live from Strava"
        chips={
          <>
            <MetaChip tone="good">Strava connected</MetaChip>
            {syncLabel && <MetaChip tone="sync">{syncLabel}</MetaChip>}
          </>
        }
        actions={
          <>
            <button type="button" className="ui-btn" onClick={() => void sync()} disabled={syncing}>
              {syncing ? 'Syncing…' : 'Sync'}
            </button>
            <HeaderLink to="/workout">Training</HeaderLink>
          </>
        }
      />

      <RunningHero
        week={data.thisWeek}
        period={period}
        rangeDays={rangeDays}
        onRangeChange={setRangeDays}
      />

      <div className="run-bento">
        <Panel title="Weekly volume" className="run-bento-chart">
          <RunningVolumeChart weeks={data.weeklyVolume} />
        </Panel>

        {data.stravaTotals && (
          <Panel title="Strava totals" className="run-bento-totals">
            <div className="run-totals-stack">
              <StravaTotalCard label="Last 4 weeks" totals={data.stravaTotals.recent4w} featured />
              <StravaTotalCard label="Year to date" totals={data.stravaTotals.ytd} />
              <StravaTotalCard label="All time" totals={data.stravaTotals.allTime} />
            </div>
          </Panel>
        )}

        {(period.bestPace5k || period.longestRun) && (
          <Panel title="Personal records" className="run-bento-prs">
            <div className="run-prs">
              {period.bestPace5k && (
                <PrCard
                  kind="pace"
                  label="Best pace"
                  hint="5k or longer"
                  title={period.bestPace5k.name}
                  value={period.bestPace5k.paceMinPerKm != null ? formatPace(period.bestPace5k.paceMinPerKm) : '—'}
                  sub={`${period.bestPace5k.distanceKm} km · ${period.bestPace5k.durationMin} min`}
                />
              )}
              {period.longestRun && (
                <PrCard
                  kind="distance"
                  label="Longest run"
                  title={period.longestRun.name}
                  value={`${period.longestRun.distanceKm} km`}
                  sub={
                    period.longestRun.paceMinPerKm != null
                      ? `${formatPace(period.longestRun.paceMinPerKm)} · ${period.longestRun.durationMin} min`
                      : `${period.longestRun.durationMin} min`
                  }
                />
              )}
            </div>
          </Panel>
        )}
      </div>

      <Panel title="Activity log" className="run-bento-feed">
        {data.runs.length > 0 ? (
          <RunFeed runs={data.runs} />
        ) : (
          <div className="run-empty-feed">
            <div className="run-empty-icon" aria-hidden>
              <IconRun />
            </div>
            <p>No runs in the last {data.rangeDays} days.</p>
            <span className="run-empty-hint">Head out — Strava will pick them up on your next sync.</span>
          </div>
        )}
      </Panel>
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

function PrCard({
  kind,
  label,
  hint,
  title,
  value,
  sub,
}: {
  kind: 'pace' | 'distance';
  label: string;
  hint?: string;
  title: string;
  value: string;
  sub: string;
}) {
  return (
    <div className={`run-pr-card run-pr-card-${kind}`}>
      <div className="run-pr-head">
        <span className="run-pr-label">{label}</span>
        {hint && <span className="run-pr-hint">{hint}</span>}
      </div>
      <span className="run-pr-value">{value}</span>
      <strong className="run-pr-title">{title}</strong>
      <span className="run-pr-sub">{sub}</span>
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
