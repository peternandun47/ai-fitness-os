import { Link } from 'react-router-dom';
import type { RunningDashboardResponse } from '../../lib/api';
import { RunningInsightChips } from './RunningInsightChips';
import { IconChat, IconToday, IconWorkout } from '../Icons';

type RangeDays = 30 | 90 | 180;

export function RunningHeader({
  data,
  rangeDays,
  onRangeChange,
  syncing,
  onSync,
  syncLabel,
}: {
  data: RunningDashboardResponse;
  rangeDays: RangeDays;
  onRangeChange: (days: RangeDays) => void;
  syncing: boolean;
  onSync: () => void;
  syncLabel: string | null;
}) {
  const coachPrefill =
    data.coach?.nextAction?.prefill ??
    'How is my running volume this week vs last week?';

  const sources: string[] = [];
  if (data.stravaConnected) sources.push('Strava');
  if (data.whoopConnected) sources.push('WHOOP');
  if (syncLabel) sources.push(syncing ? 'Syncing…' : `Synced ${syncLabel}`);

  return (
    <header className="run-header">
      <div className="run-header-main">
        <div className="run-header-title-row">
          <div>
            <h1 className="run-header-title">Running</h1>
            <p className="run-header-week">{formatWeekRange(data.endDate)}</p>
          </div>
          <div className="run-header-range run-hero-range" role="group" aria-label="Activity log range">
            {([30, 90, 180] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`run-range-btn${rangeDays === d ? ' run-range-btn-active' : ''}`}
                onClick={() => onRangeChange(d)}
                aria-pressed={rangeDays === d}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        {data.progressChips.length > 0 && <RunningInsightChips chips={data.progressChips} />}

        {sources.length > 0 && (
          <p className="run-header-meta">{sources.join(' · ')}</p>
        )}
      </div>

      <div className="run-header-actions">
        {data.stravaConnected && (
          <button
            type="button"
            className="run-quick-action"
            onClick={onSync}
            disabled={syncing}
          >
            {syncing ? 'Syncing…' : 'Sync'}
          </button>
        )}
        <Link to="/today" className="run-quick-action" title="Today">
          <IconToday />
          <span className="run-quick-action-sr">Today</span>
        </Link>
        <Link to="/workout" className="run-quick-action" title="Training">
          <IconWorkout />
          <span className="run-quick-action-sr">Training</span>
        </Link>
        <Link
          to="/chat"
          state={{ prefill: coachPrefill }}
          className="run-quick-action run-quick-action-primary"
        >
          <IconChat />
          <span>Coach</span>
        </Link>
      </div>
    </header>
  );
}

function formatWeekRange(endDate: string): string {
  const end = new Date(endDate + 'T12:00:00');
  const start = new Date(end);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} - ${fmt(end)}`;
}
