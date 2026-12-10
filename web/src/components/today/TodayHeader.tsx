import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { formatDayType } from '../training/utils';
import { IconToday } from '../Icons';

export function TodayHeader({
  data,
  syncLabel,
  syncing,
}: {
  data: TodayResponse;
  syncLabel: string | null;
  syncing: boolean;
}) {
  const date = new Date(data.date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <header className="daily-heading">
      <div>
        <p className="daily-date"><IconToday /><time dateTime={data.date}>{date}</time></p>
        <h1>{data.greeting}</h1>
        <p className="daily-day-type">{formatDayType(data.dayType)}</p>
      </div>
      {data.wearable.whoopConnected || data.cardio?.connected ? (
        <Link to="/settings" className="daily-source" aria-live="polite">
          <span className="daily-source-dot" aria-hidden />
          {syncing ? 'Checking for updates…' : syncLabel ?? 'Connected sources'}
        </Link>
      ) : (
        <Link to="/settings" className="daily-source">Manage sources <span aria-hidden>↗</span></Link>
      )}
    </header>
  );
}
