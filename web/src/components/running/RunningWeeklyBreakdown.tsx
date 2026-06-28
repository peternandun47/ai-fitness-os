import { useCallback, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RunningDashboardRun, RunningModalityStats, RunningWeekBucket } from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { SectionToggle } from '../ui/SectionToggle';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import {
  capitalizeWords,
  formatPace,
  formatShortDate,
  formatWeekday,
  todayIso,
} from '../training/utils';

function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function formatMin(min: number): string {
  if (min <= 0) return '-';
  if (min >= 60) return `${Math.floor(min / 60)}h ${min % 60}m`;
  return `${min}m`;
}

function dayToneClass(isoDate: string): string {
  const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
  const day = new Date(isoDate + 'T12:00:00').getDay();
  return `run-weekly-day-${names[day]}`;
}

function VitalCell({
  label,
  value,
  empty,
  kind,
  column,
}: {
  label: string;
  value: ReactNode;
  empty?: boolean;
  kind: 'run' | 'walk';
  column: 'dist' | 'time' | 'pace';
}) {
  const colClass = `run-weekly-col-${column}`;
  if (empty) {
    return (
      <span className={`run-weekly-cell ${colClass} run-weekly-toggle-${kind} run-weekly-cell-empty`}>
        -
      </span>
    );
  }
  return (
    <span className={`run-weekly-cell ${colClass} run-weekly-toggle-${kind} run-weekly-toggle-vital`}>
      <span className="run-weekly-vital-label">{label}</span>
      <span className="run-weekly-vital-value">{value}</span>
    </span>
  );
}

function ModalityToggleCells({ stats, kind }: { stats: RunningModalityStats; kind: 'run' | 'walk' }) {
  const walkStart = kind === 'walk' ? ' run-weekly-col-walk-start' : '';

  if (stats.sessions === 0) {
    return (
      <>
        <span className={`run-weekly-cell run-weekly-col-day run-weekly-toggle-${kind}${walkStart} run-weekly-cell-empty`}>
          -
        </span>
        <span className={`run-weekly-cell run-weekly-col-act run-weekly-toggle-${kind} run-weekly-cell-empty`}>
          -
        </span>
        <span className={`run-weekly-cell run-weekly-col-dist run-weekly-toggle-${kind} run-weekly-cell-empty`}>
          -
        </span>
        <span className={`run-weekly-cell run-weekly-col-time run-weekly-toggle-${kind} run-weekly-cell-empty`}>
          -
        </span>
        <span className={`run-weekly-cell run-weekly-col-pace run-weekly-toggle-${kind} run-weekly-cell-empty`}>
          -
        </span>
      </>
    );
  }

  const showPace = stats.avgPaceMinPerKm != null;

  return (
    <>
      <span className={`run-weekly-cell run-weekly-col-day run-weekly-toggle-${kind}${walkStart}`} />
      <span className={`run-weekly-cell run-weekly-col-act run-weekly-toggle-${kind} run-weekly-summary-tag`}>
        Total
      </span>
      <VitalCell
        kind={kind}
        column="dist"
        label="Dist"
        value={
          stats.distanceKm > 0 ? (
            <>
              {stats.distanceKm}
              <small>km</small>
            </>
          ) : (
            '-'
          )
        }
        empty={stats.distanceKm <= 0}
      />
      <VitalCell kind={kind} column="time" label="Time" value={formatMin(stats.movingMin)} />
      <VitalCell
        kind={kind}
        column="pace"
        label="Pace"
        value={showPace ? formatPace(stats.avgPaceMinPerKm!) : '-'}
        empty={!showPace}
      />
    </>
  );
}

function sortActivities(items: RunningDashboardRun[]): RunningDashboardRun[] {
  return [...items].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? ''),
  );
}

function ActivityGridCells({ activity, kind }: { activity?: RunningDashboardRun; kind: 'run' | 'walk' }) {
  const walkStart = kind === 'walk' ? ' run-weekly-col-walk-start' : '';

  if (!activity) {
    return (
      <>
        <span className={`run-weekly-cell run-weekly-col-day${walkStart} run-weekly-cell-empty`}>-</span>
        <span className="run-weekly-cell run-weekly-col-act run-weekly-cell-empty">-</span>
        <span className="run-weekly-cell run-weekly-col-dist run-weekly-cell-empty">-</span>
        <span className="run-weekly-cell run-weekly-col-time run-weekly-cell-empty">-</span>
        <span className="run-weekly-cell run-weekly-col-pace run-weekly-cell-empty">-</span>
      </>
    );
  }

  const label = activity.name?.trim() || capitalizeWords(activity.sport);
  const stravaUrl =
    activity.stravaId != null ? `https://www.strava.com/activities/${activity.stravaId}` : null;

  return (
    <>
      <span className={`run-weekly-cell run-weekly-col-day ${dayToneClass(activity.date)}${walkStart}`}>
        {formatWeekday(activity.date)}
      </span>
      <span className="run-weekly-cell run-weekly-col-act">
        {stravaUrl ? (
          <a href={stravaUrl} target="_blank" rel="noopener noreferrer" className="run-weekly-td-link">
            {label}
          </a>
        ) : (
          label
        )}
      </span>
      <span className="run-weekly-cell run-weekly-col-dist">
        {activity.distanceKm != null && activity.distanceKm > 0 ? `${activity.distanceKm} km` : '-'}
      </span>
      <span className="run-weekly-cell run-weekly-col-time">{formatMin(activity.durationMin)}</span>
      <span className="run-weekly-cell run-weekly-col-pace">
        {activity.avgPaceMinPerKm != null ? formatPace(activity.avgPaceMinPerKm) : '-'}
      </span>
    </>
  );
}

function WeekActivityGrid({
  runs,
  walks,
  section,
  mobileToggle,
}: {
  runs: RunningDashboardRun[];
  walks: RunningDashboardRun[];
  section: 'run' | 'walk';
  mobileToggle: boolean;
}) {
  const sortedRuns = sortActivities(runs);
  const sortedWalks = sortActivities(walks);

  if (mobileToggle) {
    const items = section === 'run' ? sortedRuns : sortedWalks;
    const kind = section;

    if (items.length === 0) {
      return <p className="run-weekly-none">No {section === 'run' ? 'runs' : 'walks'} this week.</p>;
    }

    return (
      <>
        <div className="run-weekly-grid-head run-weekly-grid-head-single" role="row">
          <span className="run-weekly-cell run-weekly-cell-week" role="columnheader" />
          <span className="run-weekly-cell run-weekly-col-day run-weekly-th run-weekly-th-run" role="columnheader">
            Day
          </span>
          <span className="run-weekly-cell run-weekly-col-act run-weekly-th run-weekly-th-run" role="columnheader">
            Activity
          </span>
          <span className="run-weekly-cell run-weekly-col-dist run-weekly-th run-weekly-th-run" role="columnheader">
            Dist
          </span>
          <span className="run-weekly-cell run-weekly-col-time run-weekly-th run-weekly-th-run" role="columnheader">
            Time
          </span>
          <span className="run-weekly-cell run-weekly-col-pace run-weekly-th run-weekly-th-run" role="columnheader">
            Pace
          </span>
        </div>
        {items.map((activity, i) => (
          <div key={`${activity.date}-${activity.stravaId ?? activity.name}-${i}`} className="run-weekly-grid-row run-weekly-grid-row-single" role="row">
            <span className="run-weekly-cell run-weekly-cell-week" role="cell" />
            <ActivityGridCells activity={activity} kind={kind} />
          </div>
        ))}
      </>
    );
  }

  const rowCount = Math.max(sortedRuns.length, sortedWalks.length);

  if (rowCount === 0) {
    return <p className="run-weekly-none">No activities this week.</p>;
  }

  return (
    <>
      <div className="run-weekly-grid-head" role="row">
        <span className="run-weekly-cell run-weekly-cell-week" role="columnheader" />
        <span className="run-weekly-cell run-weekly-col-day run-weekly-th run-weekly-th-run" role="columnheader">
          Day
        </span>
        <span className="run-weekly-cell run-weekly-col-act run-weekly-th run-weekly-th-run" role="columnheader">
          Activity
        </span>
        <span className="run-weekly-cell run-weekly-col-dist run-weekly-th run-weekly-th-run" role="columnheader">
          Dist
        </span>
        <span className="run-weekly-cell run-weekly-col-time run-weekly-th run-weekly-th-run" role="columnheader">
          Time
        </span>
        <span className="run-weekly-cell run-weekly-col-pace run-weekly-th run-weekly-th-run" role="columnheader">
          Pace
        </span>
        <span
          className="run-weekly-cell run-weekly-col-day run-weekly-col-walk-start run-weekly-th run-weekly-th-walk"
          role="columnheader"
        >
          Day
        </span>
        <span className="run-weekly-cell run-weekly-col-act run-weekly-th run-weekly-th-walk" role="columnheader">
          Activity
        </span>
        <span className="run-weekly-cell run-weekly-col-dist run-weekly-th run-weekly-th-walk" role="columnheader">
          Dist
        </span>
        <span className="run-weekly-cell run-weekly-col-time run-weekly-th run-weekly-th-walk" role="columnheader">
          Time
        </span>
        <span className="run-weekly-cell run-weekly-col-pace run-weekly-th run-weekly-th-walk" role="columnheader">
          Pace
        </span>
      </div>
      {Array.from({ length: rowCount }, (_, i) => (
        <div key={i} className="run-weekly-grid-row" role="row">
          <span className="run-weekly-cell run-weekly-cell-week" role="cell" />
          <ActivityGridCells activity={sortedRuns[i]} kind="run" />
          <ActivityGridCells activity={sortedWalks[i]} kind="walk" />
        </div>
      ))}
    </>
  );
}

export function RunningWeeklyBreakdown({ weeks }: { weeks: RunningWeekBucket[] }) {
  const currentWeek = weekStartMonday(todayIso());
  const ordered = [...weeks].reverse();
  const [expandedWeek, setExpandedWeek] = useState<string | null>(currentWeek);
  const mobileToggle = useMediaQuery('(max-width: 768px)');
  const [section, setSection] = useState<'run' | 'walk'>('run');

  const toggleWeek = useCallback((weekStart: string, hasActivities: boolean) => {
    if (!hasActivities) return;
    setExpandedWeek((prev) => (prev === weekStart ? null : weekStart));
  }, []);

  const onSummaryKeyDown = (weekStart: string, hasActivities: boolean, e: KeyboardEvent) => {
    if (!hasActivities) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleWeek(weekStart, hasActivities);
    }
  };

  return (
    <div className={`run-weekly${mobileToggle ? ` run-weekly-section-${section}` : ''}`}>
      <header className="run-weekly-head">
        <span className="run-weekly-head-week">Week</span>
        <span className="run-weekly-head-run">Run</span>
        <span className="run-weekly-head-walk">Walk</span>
      </header>

      {mobileToggle && (
        <SectionToggle
          className="run-weekly-section-toggle"
          ariaLabel="Weekly breakdown section"
          value={section}
          onChange={setSection}
          options={[
            { value: 'run', label: 'Run' },
            { value: 'walk', label: 'Walk' },
          ]}
        />
      )}

      <div className="run-weekly-stack">
        {ordered.map((w) => {
          const isCurrent = w.weekStart === currentWeek;
          const isOpen = expandedWeek === w.weekStart;
          const hasActivities = w.activities.length > 0;
          const label = stripYearFromChartLabel(formatShortDate(w.weekStart));
          const runs = w.activities.filter((a) => a.activityKind === 'run');
          const walks = w.activities.filter((a) => a.activityKind === 'walk');

          return (
            <section
              key={w.weekStart}
              className={`run-weekly-block${isCurrent ? ' run-weekly-block-current' : ''}${isOpen ? ' run-weekly-block-open' : ''}${!hasActivities ? ' run-weekly-block-empty' : ''}`}
            >
              <div className="run-weekly-sheet" role="table">
                <div
                  className={`run-weekly-summary-row${hasActivities ? ' run-weekly-summary-row-clickable' : ''}`}
                  role={hasActivities ? 'button' : undefined}
                  tabIndex={hasActivities ? 0 : undefined}
                  aria-expanded={hasActivities ? isOpen : undefined}
                  onClick={hasActivities ? () => toggleWeek(w.weekStart, true) : undefined}
                  onKeyDown={(e) => onSummaryKeyDown(w.weekStart, hasActivities, e)}
                >
                  <span className="run-weekly-cell run-weekly-cell-week" role="cell">
                    <span className="run-weekly-trigger-week">
                      {hasActivities && (
                        <span
                          className={`run-weekly-chevron${isOpen ? ' run-weekly-chevron-open' : ''}`}
                          aria-hidden
                        />
                      )}
                      <span className="run-weekly-date-wrap">
                        <span className="run-weekly-date">{label}</span>
                        {isCurrent && <span className="run-weekly-now">This week</span>}
                      </span>
                    </span>
                  </span>
                  {(!mobileToggle || section === 'run') && <ModalityToggleCells stats={w.run} kind="run" />}
                  {(!mobileToggle || section === 'walk') && <ModalityToggleCells stats={w.walk} kind="walk" />}
                </div>

                {isOpen && hasActivities && (
                  <WeekActivityGrid
                    runs={runs}
                    walks={walks}
                    section={section}
                    mobileToggle={mobileToggle}
                  />
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
