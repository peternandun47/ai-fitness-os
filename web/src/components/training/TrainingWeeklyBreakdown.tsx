import { useCallback, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type {
  MuscleBucketStats,
  TrainingActivityStats,
  TrainingWeekActivity,
  TrainingWeekBucket,
  TrainingWeekDayExercise,
  TrainingWeekDaySession,
} from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { capitalizeWords, formatShortDate, formatWeekday, todayIso, weeklyDayToneClass } from './utils';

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

function formatStrengthDuration(durationMin: number): string {
  if (durationMin <= 0) return '—';
  const formatted = formatMin(durationMin);
  return formatted === '-' ? '—' : formatted;
}

function VitalCell({
  label,
  value,
  empty,
  column,
  kind = 'strength',
}: {
  label: string;
  value: ReactNode;
  empty?: boolean;
  column: 'vol' | 'sess' | 'sets' | 'time' | 'dist' | 'pace';
  kind?: 'strength' | 'activity';
}) {
  const colClass = `trn-weekly-col-${column}`;
  const kindClass = kind === 'activity' ? ' trn-weekly-toggle-activity' : '';
  if (empty) {
    return <span className={`trn-weekly-cell ${colClass}${kindClass} trn-weekly-cell-empty`}>-</span>;
  }
  return (
    <span className={`trn-weekly-cell ${colClass}${kindClass} trn-weekly-toggle-vital`}>
      <span className="trn-weekly-vital-label">{label}</span>
      <span className="trn-weekly-vital-value">{value}</span>
    </span>
  );
}

function StrengthSummaryCells({ week }: { week: TrainingWeekBucket }) {
  const hasData = week.strengthSessions > 0;

  if (!hasData) {
    return (
      <>
        <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-cell-empty">-</span>
        <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-cell-empty">-</span>
        <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-cell-empty">-</span>
        <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-cell-empty">-</span>
      </>
    );
  }

  return (
    <>
      <VitalCell
        column="vol"
        label="Volume"
        value={
          week.totalVolumeKg > 0 ? (
            <>
              {week.totalVolumeKg.toLocaleString()}
              <small>kg</small>
            </>
          ) : (
            '-'
          )
        }
        empty={week.totalVolumeKg <= 0}
      />
      <VitalCell column="sess" label="Sessions" value={String(week.strengthSessions)} />
      <VitalCell column="sets" label="Sets" value={week.totalSets > 0 ? String(week.totalSets) : '-'} empty={week.totalSets <= 0} />
      <VitalCell column="time" label="Time" value={formatMin(week.liftingMin)} empty={week.liftingMin <= 0} />
    </>
  );
}

function ActivitySummaryCells({ stats }: { stats: TrainingActivityStats }) {
  const activityStart = ' trn-weekly-col-activity-start';

  if (stats.sessions === 0) {
    return (
      <>
        <span className={`trn-weekly-cell trn-weekly-col-day trn-weekly-toggle-activity${activityStart} trn-weekly-cell-empty`}>
          -
        </span>
        <span className="trn-weekly-cell trn-weekly-col-act trn-weekly-toggle-activity trn-weekly-cell-empty">-</span>
        <span className="trn-weekly-cell trn-weekly-col-dist trn-weekly-toggle-activity trn-weekly-cell-empty">-</span>
        <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-toggle-activity trn-weekly-cell-empty">-</span>
      </>
    );
  }

  return (
    <>
      <span className={`trn-weekly-cell trn-weekly-col-day trn-weekly-toggle-activity${activityStart}`} />
      <span className="trn-weekly-cell trn-weekly-col-act trn-weekly-toggle-activity trn-weekly-summary-tag">Total</span>
      <VitalCell
        kind="activity"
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
      <VitalCell kind="activity" column="time" label="Time" value={formatMin(stats.durationMin)} empty={stats.durationMin <= 0} />
    </>
  );
}

function ActivityDayRows({
  activities,
  dayClass,
  date,
}: {
  activities: TrainingWeekActivity[];
  dayClass: string;
  date: string;
}) {
  if (activities.length === 0) {
    return (
      <div className="trn-weekly-activity-row trn-weekly-activity-row-empty" role="row">
        <span className={`trn-weekly-activity-cell trn-weekly-activity-day ${dayClass}`}>
          {formatWeekday(date)}
        </span>
        <span className="trn-weekly-activity-cell trn-weekly-activity-name trn-weekly-cell-empty">—</span>
        <span className="trn-weekly-activity-cell trn-weekly-activity-metric trn-weekly-cell-empty">—</span>
        <span className="trn-weekly-activity-cell trn-weekly-activity-metric trn-weekly-cell-empty">—</span>
      </div>
    );
  }

  return (
    <>
      {activities.map((activity, i) => {
        const stravaUrl =
          activity.stravaId != null ? `https://www.strava.com/activities/${activity.stravaId}` : null;
        const label = capitalizeWords(activity.title);
        const showDay = i === 0;

        return (
          <div key={`${activity.date}-${activity.title}-${i}`} className="trn-weekly-activity-row" role="row">
            <span className={`trn-weekly-activity-cell trn-weekly-activity-day ${dayClass}`}>
              {showDay ? formatWeekday(activity.date) : ''}
            </span>
            <span className="trn-weekly-activity-cell trn-weekly-activity-name">
              {stravaUrl ? (
                <a href={stravaUrl} target="_blank" rel="noopener noreferrer" className="trn-weekly-td-link">
                  {label}
                </a>
              ) : (
                label
              )}
            </span>
            <span className="trn-weekly-activity-cell trn-weekly-activity-metric">
              {activity.distanceKm != null && activity.distanceKm > 0 ? `${activity.distanceKm} km` : '-'}
            </span>
            <span className="trn-weekly-activity-cell trn-weekly-activity-metric">
              {formatMin(activity.durationMin)}
            </span>
          </div>
        );
      })}
    </>
  );
}

function StrengthPanelHeader() {
  return (
    <div className="trn-weekly-strength-head" role="row">
      <span className="trn-weekly-cell trn-weekly-cell-week trn-weekly-th trn-weekly-th-strength">Day</span>
      <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-th trn-weekly-th-strength">Volume</span>
      <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-th trn-weekly-th-strength">Exercise</span>
      <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-th trn-weekly-th-strength">Sets</span>
      <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-th trn-weekly-th-strength">Time</span>
      <span className="trn-weekly-cell trn-weekly-col-top trn-weekly-th trn-weekly-th-strength">Top set</span>
    </div>
  );
}

function ActivityPanelHeader() {
  return (
    <div className="trn-weekly-activity-head" role="row">
      <span className="trn-weekly-activity-th" role="columnheader">
        Day
      </span>
      <span className="trn-weekly-activity-th" role="columnheader">
        Activity
      </span>
      <span className="trn-weekly-activity-th" role="columnheader">
        Dist
      </span>
      <span className="trn-weekly-activity-th" role="columnheader">
        Time
      </span>
    </div>
  );
}

function formatLoadReps(loadKg: number | null, reps: number | null): string {
  if (loadKg != null && reps != null) return `${loadKg}×${reps}`;
  if (reps != null) return `${reps} reps`;
  if (loadKg != null) return `${loadKg} kg`;
  return '—';
}

function exerciseQuery(ex: TrainingWeekDayExercise): string {
  return ex.canonicalId || ex.name;
}

function isTopSet(
  set: { loadKg: number | null; reps: number | null },
  topLoadKg: number | null,
  topReps: number | null
): boolean {
  return (set.loadKg ?? null) === topLoadKg && (set.reps ?? null) === topReps;
}

function exerciseKey(ex: TrainingWeekDayExercise, index: number): string {
  return `${ex.date}|${ex.name}|${index}`;
}

function ExerciseLiftBlock({
  ex,
  isOpen,
  onToggle,
  showSessionTime,
  showDayLabel,
  dayClass,
}: {
  ex: TrainingWeekDayExercise;
  isOpen: boolean;
  onToggle: () => void;
  showSessionTime: boolean;
  showDayLabel: boolean;
  dayClass: string;
}) {
  const setRows = ex.setRows ?? [];
  const hasSets = setRows.length > 0;

  const onSummaryKeyDown = (e: KeyboardEvent) => {
    if (!hasSets) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };

  return (
    <div className={`trn-weekly-exercise-block${isOpen ? ' trn-weekly-exercise-block-open' : ''}`}>
      <div
        className={`trn-weekly-exercise-summary-row${hasSets ? ' trn-weekly-exercise-summary-clickable' : ''}`}
        role={hasSets ? 'button' : undefined}
        tabIndex={hasSets ? 0 : undefined}
        aria-expanded={hasSets ? isOpen : undefined}
        onClick={hasSets ? onToggle : undefined}
        onKeyDown={onSummaryKeyDown}
      >
        <span className={`trn-weekly-cell trn-weekly-cell-week trn-weekly-exercise-day ${dayClass}`}>
          {showDayLabel ? formatWeekday(ex.date) : ''}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-exercise-metric">
          {ex.volumeKg > 0 ? `${ex.volumeKg.toLocaleString()} kg` : '—'}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-exercise-name">
          <span className="trn-weekly-exercise-trigger">
            {hasSets && (
              <span className={`trn-weekly-chevron trn-weekly-chevron-ex${isOpen ? ' trn-weekly-chevron-open' : ''}`} aria-hidden />
            )}
            <Link
              to={`/workout/exercise?q=${encodeURIComponent(exerciseQuery(ex))}`}
              className="trn-weekly-exercise-link"
              onClick={(e) => e.stopPropagation()}
            >
              {ex.name}
            </Link>
          </span>
        </span>
        <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-exercise-metric">
          {ex.sets > 0 ? ex.sets : '—'}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-exercise-metric trn-weekly-exercise-time">
          {showSessionTime ? formatStrengthDuration(ex.durationMin ?? 0) : '—'}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-top trn-weekly-exercise-metric trn-weekly-exercise-best">
          <span className="trn-weekly-exercise-load-reps">{formatLoadReps(ex.topLoadKg, ex.topReps)}</span>
        </span>
      </div>
      {isOpen &&
        setRows.map((set) => {
          const top = isTopSet(set, ex.topLoadKg, ex.topReps);
          return (
            <div key={`${ex.date}-${ex.name}-${set.setNumber}`} className="trn-weekly-exercise-row trn-weekly-exercise-row-set" role="row">
              <span className="trn-weekly-cell trn-weekly-cell-week" />
              <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-exercise-metric trn-weekly-cell-empty">—</span>
              <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-exercise-set-label">
                Set {set.setNumber}
              </span>
              <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-exercise-metric trn-weekly-cell-empty">—</span>
              <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-exercise-metric trn-weekly-cell-empty">—</span>
              <span className="trn-weekly-cell trn-weekly-col-top trn-weekly-exercise-metric trn-weekly-exercise-load-reps">
                <span>{formatLoadReps(set.loadKg, set.reps)}</span>
                {top && <span className="trn-weekly-exercise-best-tag">top</span>}
              </span>
            </div>
          );
        })}
    </div>
  );
}

function collectWeekDates(
  sessions: TrainingWeekDaySession[],
  exercises: TrainingWeekDayExercise[],
  activities: TrainingWeekActivity[]
): string[] {
  const dates = new Set<string>();
  for (const s of sessions) dates.add(s.date);
  for (const e of exercises) dates.add(e.date);
  for (const a of activities) dates.add(a.date);
  return [...dates].sort((a, b) => b.localeCompare(a));
}

function sortActivities(activities: TrainingWeekActivity[]): TrainingWeekActivity[] {
  return [...activities].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

function sessionsForStrengthTable(
  sessions: TrainingWeekDaySession[],
  exercises: TrainingWeekDayExercise[]
): TrainingWeekDaySession[] {
  const datesWithExercises = new Set(exercises.map((e) => e.date));
  return sessions.filter((s) => {
    if (!datesWithExercises.has(s.date)) return true;
    return s.sets === 0 && s.volumeKg === 0;
  });
}

type StrengthTableRow =
  | { type: 'session'; session: TrainingWeekDaySession; key: string }
  | { type: 'exercise'; ex: TrainingWeekDayExercise; index: number };

function buildStrengthTableRows(
  sessions: TrainingWeekDaySession[],
  exercises: TrainingWeekDayExercise[]
): StrengthTableRow[] {
  const tableSessions = sessionsForStrengthTable(sessions, exercises);
  const rows: StrengthTableRow[] = [
    ...tableSessions.map((session, i) => ({
      type: 'session' as const,
      session,
      key: `session-${session.date}-${session.title}-${i}`,
    })),
    ...exercises.map((ex, index) => ({ type: 'exercise' as const, ex, index })),
  ];

  rows.sort((a, b) => {
    const dateA = a.type === 'session' ? a.session.date : a.ex.date;
    const dateB = b.type === 'session' ? b.session.date : b.ex.date;
    const cmp = dateB.localeCompare(dateA);
    if (cmp !== 0) return cmp;
    if (a.type !== b.type) return a.type === 'session' ? -1 : 1;
    if (a.type === 'exercise' && b.type === 'exercise') return a.ex.name.localeCompare(b.ex.name);
    return 0;
  });

  return rows;
}

function SessionStrengthRow({
  session,
  showDayLabel,
  dayClass,
}: {
  session: TrainingWeekDaySession;
  showDayLabel: boolean;
  dayClass: string;
}) {
  return (
    <div className="trn-weekly-exercise-block trn-weekly-session-row">
      <div className="trn-weekly-exercise-summary-row">
        <span className={`trn-weekly-cell trn-weekly-cell-week trn-weekly-exercise-day ${dayClass}`}>
          {showDayLabel ? formatWeekday(session.date) : ''}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-exercise-metric">
          {session.volumeKg > 0 ? `${session.volumeKg.toLocaleString()} kg` : '—'}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-exercise-name">
          <span className="trn-weekly-session-label">{capitalizeWords(session.title)}</span>
        </span>
        <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-exercise-metric">
          {session.sets > 0 ? session.sets : '—'}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-exercise-metric trn-weekly-exercise-time">
          {formatStrengthDuration(session.durationMin)}
        </span>
        <span className="trn-weekly-cell trn-weekly-col-top trn-weekly-exercise-metric">—</span>
      </div>
    </div>
  );
}

function DaySyncBlock({
  date,
  sessions,
  exercises,
  activities,
  expandedExercises,
  toggleExercise,
}: {
  date: string;
  sessions: TrainingWeekDaySession[];
  exercises: TrainingWeekDayExercise[];
  activities: TrainingWeekActivity[];
  expandedExercises: Set<string>;
  toggleExercise: (key: string, hasSets: boolean) => void;
}) {
  const dayClass = weeklyDayToneClass(date);
  const tableRows = buildStrengthTableRows(sessions, exercises);
  const dayActivities = sortActivities(activities);

  return (
    <section className={`trn-weekly-day-group ${dayClass}`} aria-label={formatWeekday(date)}>
      <div className="trn-weekly-detail-split trn-weekly-day-sync">
        <div className="trn-weekly-detail-strength">
          <div className="trn-weekly-strength-panel" role="table">
            {tableRows.length > 0 ? (
              tableRows.map((row, rowIndex) => {
                const showDayLabel = rowIndex === 0;
                if (row.type === 'session') {
                  return (
                    <SessionStrengthRow
                      key={row.key}
                      session={row.session}
                      showDayLabel={showDayLabel}
                      dayClass={dayClass}
                    />
                  );
                }
                const ex = row.ex;
                const key = exerciseKey(ex, row.index);
                const hasSets = (ex.setRows?.length ?? 0) > 0;
                const prevExercise = tableRows
                  .slice(0, rowIndex)
                  .reverse()
                  .find((r): r is Extract<StrengthTableRow, { type: 'exercise' }> => r.type === 'exercise');
                const showSessionTime = !prevExercise || prevExercise.ex.workoutId !== ex.workoutId;
                return (
                  <ExerciseLiftBlock
                    key={key}
                    ex={ex}
                    isOpen={expandedExercises.has(key)}
                    onToggle={() => toggleExercise(key, hasSets)}
                    showSessionTime={showSessionTime}
                    showDayLabel={showDayLabel}
                    dayClass={dayClass}
                  />
                );
              })
            ) : (
              <div className="trn-weekly-day-empty-row" role="row">
                <span className={`trn-weekly-cell trn-weekly-cell-week trn-weekly-exercise-day ${dayClass}`}>
                  {formatWeekday(date)}
                </span>
                <span className="trn-weekly-cell trn-weekly-col-vol trn-weekly-cell-empty">—</span>
                <span className="trn-weekly-cell trn-weekly-col-sess trn-weekly-cell-empty">—</span>
                <span className="trn-weekly-cell trn-weekly-col-sets trn-weekly-cell-empty">—</span>
                <span className="trn-weekly-cell trn-weekly-col-time trn-weekly-cell-empty">—</span>
                <span className="trn-weekly-cell trn-weekly-col-top trn-weekly-cell-empty">—</span>
              </div>
            )}
          </div>
        </div>
        <div className="trn-weekly-detail-activity">
          <div className="trn-weekly-activity-panel" role="table">
            <ActivityDayRows activities={dayActivities} dayClass={dayClass} date={date} />
          </div>
        </div>
      </div>
    </section>
  );
}

function WeekExerciseGrid({
  exercises,
  sessions,
  activities,
}: {
  exercises: TrainingWeekDayExercise[];
  sessions: TrainingWeekDaySession[];
  activities: TrainingWeekActivity[];
}) {
  const [expandedExercises, setExpandedExercises] = useState<Set<string>>(() => new Set());

  const toggleExercise = useCallback((key: string, hasSets: boolean) => {
    if (!hasSets) return;
    setExpandedExercises((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  if (exercises.length === 0 && sessions.length === 0 && activities.length === 0) {
    return <p className="trn-weekly-none">No strength sessions this week.</p>;
  }

  const dates = collectWeekDates(sessions, exercises, activities);

  return (
    <div className="trn-weekly-detail-root">
      <div className="trn-weekly-detail-split trn-weekly-detail-headers">
        <div className="trn-weekly-detail-strength">
          <div className="trn-weekly-strength-panel" role="table">
            <StrengthPanelHeader />
          </div>
        </div>
        <div className="trn-weekly-detail-activity">
          <div className="trn-weekly-activity-panel" role="table">
            <ActivityPanelHeader />
          </div>
        </div>
      </div>
      <div className="trn-weekly-day-groups">
        {dates.map((date) => (
          <DaySyncBlock
            key={date}
            date={date}
            sessions={sessions.filter((s) => s.date === date)}
            exercises={exercises.filter((e) => e.date === date)}
            activities={activities.filter((a) => a.date === date)}
            expandedExercises={expandedExercises}
            toggleExercise={toggleExercise}
          />
        ))}
      </div>
    </div>
  );
}

function MuscleWeekGrid({ buckets }: { buckets: MuscleBucketStats[] }) {
  const active = buckets.filter((b) => b.sets > 0);
  if (active.length === 0) {
    return <p className="trn-weekly-none">No muscle-group data this week — sets map from logged lifts.</p>;
  }

  const maxSets = Math.max(...active.map((b) => b.sets), 1);

  return (
    <div className="trn-weekly-muscle-panel">
      <div className="trn-weekly-muscle-head" role="row">
        {buckets.map((b) => (
          <span key={b.bucket} className="trn-weekly-muscle-th" role="columnheader">
            {b.label}
          </span>
        ))}
      </div>
      <div className="trn-weekly-muscle-row" role="row">
        {buckets.map((b) => {
          const pct = b.sets > 0 ? Math.max(12, Math.round((b.sets / maxSets) * 100)) : 0;
          return (
            <div key={b.bucket} className={`trn-weekly-muscle-cell${b.sets > 0 ? ' trn-weekly-muscle-cell-active' : ''}`} role="cell">
              <span className="trn-weekly-muscle-sets">{b.sets > 0 ? b.sets : '—'}</span>
              <span className="trn-weekly-muscle-sub">{b.sets > 0 ? `${b.volumeKg.toLocaleString()} kg` : ''}</span>
              <span className="trn-weekly-muscle-bar" aria-hidden>
                <span className="trn-weekly-muscle-bar-fill" style={{ height: `${pct}%` }} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TrainingWeeklyBreakdown({ weeks }: { weeks: TrainingWeekBucket[] }) {
  const currentWeek = weekStartMonday(todayIso());
  const ordered = [...weeks].reverse();
  const [expandedWeek, setExpandedWeek] = useState<string | null>(currentWeek);

  const toggleWeek = useCallback((weekStart: string, hasData: boolean) => {
    if (!hasData) return;
    setExpandedWeek((prev) => (prev === weekStart ? null : weekStart));
  }, []);

  const onSummaryKeyDown = (weekStart: string, hasData: boolean, e: KeyboardEvent) => {
    if (!hasData) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleWeek(weekStart, hasData);
    }
  };

  return (
    <div className="trn-weekly">
      <header className="trn-weekly-head">
        <span className="trn-weekly-head-week">Week</span>
        <span className="trn-weekly-head-strength">Strength</span>
        <span className="trn-weekly-head-activity">Activity</span>
      </header>

      <div className="trn-weekly-stack">
        {ordered.map((w) => {
          const isCurrent = w.weekStart === currentWeek;
          const isOpen = expandedWeek === w.weekStart;
          const hasData = w.strengthSessions > 0 || w.liftingMin > 0 || (w.activity?.sessions ?? 0) > 0;
          const activityStats = w.activity ?? { sessions: 0, durationMin: 0, distanceKm: 0 };
          const weekActivities = w.activities ?? [];
          const label = stripYearFromChartLabel(formatShortDate(w.weekStart));
          const delta =
            w.volumeDeltaKg != null && w.volumeDeltaKg !== 0
              ? `${w.volumeDeltaKg > 0 ? '+' : ''}${w.volumeDeltaKg} kg`
              : null;

          return (
            <section
              key={w.weekStart}
              className={`trn-weekly-block${isCurrent ? ' trn-weekly-block-current' : ''}${isOpen ? ' trn-weekly-block-open' : ''}${!hasData ? ' trn-weekly-block-empty' : ''}`}
            >
              <div className="trn-weekly-sheet" role="table">
                <div
                  className={`trn-weekly-summary-row${hasData ? ' trn-weekly-summary-row-clickable' : ''}`}
                  role={hasData ? 'button' : undefined}
                  tabIndex={hasData ? 0 : undefined}
                  aria-expanded={hasData ? isOpen : undefined}
                  onClick={hasData ? () => toggleWeek(w.weekStart, true) : undefined}
                  onKeyDown={(e) => onSummaryKeyDown(w.weekStart, hasData, e)}
                >
                  <span className="trn-weekly-cell trn-weekly-cell-week" role="cell">
                    <span className="trn-weekly-trigger-week">
                      {hasData && (
                        <span className={`trn-weekly-chevron${isOpen ? ' trn-weekly-chevron-open' : ''}`} aria-hidden />
                      )}
                      <span className="trn-weekly-date-wrap">
                        <span className="trn-weekly-date">{label}</span>
                        {isCurrent && <span className="trn-weekly-now">This week</span>}
                        {delta && <span className="trn-weekly-delta">{delta}</span>}
                      </span>
                    </span>
                  </span>
                  <StrengthSummaryCells week={w} />
                  <ActivitySummaryCells stats={activityStats} />
                </div>

                {isOpen && hasData && (
                  <>
                    <WeekExerciseGrid
                      key={w.weekStart}
                      exercises={w.dayExercises ?? []}
                      sessions={w.daySessions ?? []}
                      activities={weekActivities}
                    />
                    <MuscleWeekGrid buckets={w.muscleBuckets} />
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
