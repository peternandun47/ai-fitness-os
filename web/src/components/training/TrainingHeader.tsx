import { Link } from 'react-router-dom';
import type { TrainingDashboardResponse, TrainingDayResponse } from '../../lib/api';
import { IconChat, IconRun, IconToday } from '../Icons';
import { addDays, formatDateLong, formatDayType } from './utils';

export function TrainingHeader({
  day,
  dashboard,
  isToday,
  todayDate,
  onPrevDay,
  onNextDay,
  onToday,
}: {
  day: TrainingDayResponse;
  dashboard?: TrainingDashboardResponse | null;
  isToday: boolean;
  todayDate: string;
  onPrevDay: () => void;
  onNextDay: () => void;
  onToday: () => void;
}) {
  const tomorrow = addDays(day.date, 1);
  const coachPrefill = dashboard
    ? dashboard.progressInsight.length < 120
      ? dashboard.progressInsight
      : 'How should I structure my lifts this week based on recovery?'
    : 'How should I structure my lifts this week based on recovery?';

  const meta: string[] = [];
  if (day.load.recovery != null) meta.push(`Recovery ${Math.round(day.load.recovery)}%`);
  if (day.load.strain != null) meta.push(`Strain ${day.load.strain.toFixed(1)}`);
  if (day.summary.runWalkSessions > 0) {
    meta.push(`${day.summary.runWalkSessions} run/walk on Running`);
  }

  return (
    <header className="trn-header">
      <div className="trn-header-main">
        <div className="trn-header-title-row">
          <div>
            <h1 className="trn-header-title">Training</h1>
            <p className="trn-header-week">
              {isToday ? 'Today' : formatDateLong(day.date)}
              {dashboard ? ` · ${formatWeekRange(dashboard.endDate)}` : ''}
            </p>
          </div>
          <div className="trn-header-date trn-hero-range" role="group" aria-label="Change day">
            <button type="button" className="trn-range-btn" onClick={onPrevDay} aria-label="Previous day">
              ←
            </button>
            {!isToday && (
              <button type="button" className="trn-range-btn" onClick={onToday}>
                Today
              </button>
            )}
            <button
              type="button"
              className="trn-range-btn"
              onClick={onNextDay}
              disabled={isToday || tomorrow > todayDate}
              aria-label="Next day"
            >
              →
            </button>
          </div>
        </div>

        <div className="trn-header-chips">
          <span className="trn-header-chip">{formatDayType(day.dayType)}</span>
          {day.summary.activityCount > 0 && (
            <span className="trn-header-chip trn-header-chip-active">
              {day.summary.activityCount} session{day.summary.activityCount === 1 ? '' : 's'}
            </span>
          )}
          {day.summary.totalVolumeKg > 0 && (
            <span className="trn-header-chip">{day.summary.totalVolumeKg.toLocaleString()} kg</span>
          )}
        </div>

        {meta.length > 0 && <p className="trn-header-meta">{meta.join(' · ')}</p>}
      </div>

      <div className="trn-header-actions">
        <Link to="/running" className="trn-quick-action" title="Running">
          <IconRun />
          <span className="trn-quick-action-sr">Running</span>
        </Link>
        <Link to="/workout/exercise" className="trn-quick-action">
          Exercises
        </Link>
        <Link to="/workout/history" className="trn-quick-action">
          History
        </Link>
        <Link to="/today" className="trn-quick-action" title="Today">
          <IconToday />
          <span className="trn-quick-action-sr">Today</span>
        </Link>
        <Link
          to="/chat"
          state={{ prefill: coachPrefill }}
          className="trn-quick-action trn-quick-action-primary"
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
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}
