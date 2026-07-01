import { underscoreToSpace } from '../lib/string-utils';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProfileTimelineEvent, ProfileTimelineResponse, ProfileTimelineTarget } from '../lib/api';
import { TimelineScrubber } from './TimelineScrubber';

type FilterKey = 'all' | 'weekly_review' | 'weight' | 'plan';

const TYPE_LABELS: Record<ProfileTimelineEvent['type'], string> = {
  onboarding: 'Started',
  phase: 'Phase',
  weight: 'Weight',
  weekly_review: 'Weekly review',
  target_change: 'Plan change',
};

const PLAN_TYPES = new Set<ProfileTimelineEvent['type']>(['target_change', 'phase', 'onboarding']);

const EMPTY_RANGE = { start: '', end: '', today: '', months: 3, pastMonths: 2, futureMonths: 1 };

const EMPTY_TARGET = {
  weightKg: null,
  setAt: null,
  lastUpdatedAt: null,
  targetDate: null,
  projectedAt: null,
  weeklyRateKg: null,
  paceSource: null,
  history: [],
};

export function ProfileTimeline({
  data,
  headerAction = { to: '/profile', label: 'Edit profile' },
}: {
  data: ProfileTimelineResponse;
  headerAction?: { to: string; label: string } | null;
}) {
  const {
    events,
    weightSeries,
    weightProjection = [],
    targetWeightKg,
    currentWeightKg,
    phaseType,
    range = EMPTY_RANGE,
    phaseBands = [],
    target = EMPTY_TARGET,
    summary = { weightTrendKg: null, toTargetKg: null, progressPct: null, weeksTracked: 0, weightDays: 0 },
    latestWeeklyReview = null,
  } = data;
  const [filter, setFilter] = useState<FilterKey>('all');

  const filtered = useMemo(() => {
    let list = events;
    if (filter === 'weekly_review') list = events.filter((e) => e.type === 'weekly_review');
    else if (filter === 'weight') list = events.filter((e) => e.type === 'weight');
    else if (filter === 'plan') list = events.filter((e) => PLAN_TYPES.has(e.type));

    if (latestWeeklyReview && filter === 'all') {
      list = list.filter((e) => e.id !== latestWeeklyReview.id);
    }
    return list;
  }, [events, filter, latestWeeklyReview]);

  const grouped = useMemo(() => groupByMonth(filtered), [filtered]);
  const progressPct = summary.progressPct;

  const filters: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'weekly_review', label: 'Reviews' },
    { key: 'weight', label: 'Weight' },
    { key: 'plan', label: 'Plan' },
  ];

  return (
    <section className="ptl">
      <div className="ptl-ambient" aria-hidden />

      <header className="ptl-header">
        <div>
          <p className="ptl-eyebrow">Progress</p>
          <h2 className="ptl-heading">Timeline</h2>
          {range.months > 0 && (
            <p className="ptl-header-range">
              {range.futureMonths > 0
                ? `${range.pastMonths} mo history · ${range.futureMonths} mo ahead`
                : `Last ${range.pastMonths} months`}
            </p>
          )}
        </div>
        {headerAction && (
          <Link to={headerAction.to} className="ptl-header-link">
            {headerAction.label}
          </Link>
        )}
      </header>

      <div className="ptl-dashboard">
        <div className="ptl-primary">
          {currentWeightKg != null ? (
            <p className="ptl-weight">
              {currentWeightKg.toFixed(1)}
              <span className="ptl-weight-unit">kg</span>
            </p>
          ) : (
            <p className="ptl-weight ptl-weight--empty">-</p>
          )}

          {phaseType && (
            <span className="ptl-phase">{underscoreToSpace(phaseType)}</span>
          )}

          <dl className="ptl-meta">
            {targetWeightKg != null && (
              <div className="ptl-meta-item ptl-meta-item--target">
                <dt>Target</dt>
                <dd>{targetWeightKg.toFixed(1)} kg</dd>
                {target.setAt && (
                  <p className="ptl-meta-date">
                    Set {formatDate(target.setAt)}
                    {targetWasUpdated(target) && target.lastUpdatedAt && (
                      <> · updated {formatShortDate(target.lastUpdatedAt)}</>
                    )}
                  </p>
                )}
              </div>
            )}
            {target.targetDate && (
              <div className="ptl-meta-item">
                <dt>Goal by</dt>
                <dd>{formatDate(target.targetDate)}</dd>
                {target.weeklyRateKg != null && target.paceSource === 'goal_date' && (
                  <p className="ptl-meta-date">
                    needs {formatSigned(Math.abs(target.weeklyRateKg))} kg/wk
                  </p>
                )}
              </div>
            )}
            {target.projectedAt && !target.targetDate && (
              <div className="ptl-meta-item">
                <dt>Est. reach</dt>
                <dd>{formatDate(target.projectedAt)}</dd>
                {target.weeklyRateKg != null && (
                  <p className="ptl-meta-date">
                    at {formatSigned(target.weeklyRateKg)} kg/wk pace
                    {target.paceSource === 'default' ? ' (planned)' : ''}
                  </p>
                )}
              </div>
            )}
            {summary.toTargetKg != null && (
              <div className="ptl-meta-item">
                <dt>{toGoalLabel(summary.toTargetKg, targetWeightKg, currentWeightKg)}</dt>
                <dd className={summary.toTargetKg <= 0 ? 'ptl-good' : undefined}>
                  {formatToGoal(summary.toTargetKg, targetWeightKg, currentWeightKg)}
                </dd>
              </div>
            )}
            {summary.weightTrendKg != null && (
              <div className="ptl-meta-item">
                <dt>Since start</dt>
                <dd>{formatSigned(summary.weightTrendKg)} kg</dd>
              </div>
            )}
            {summary.weeksTracked > 0 && (
              <div className="ptl-meta-item">
                <dt>Reviews</dt>
                <dd>{summary.weeksTracked}</dd>
              </div>
            )}
          </dl>

          {progressPct != null && targetWeightKg != null && (
            <div className="ptl-progress">
              <div className="ptl-progress-top">
                <span>
                  Toward {targetWeightKg.toFixed(1)} kg
                  {target.setAt && <span className="ptl-progress-since"> · since {formatShortDate(target.setAt)}</span>}
                </span>
                <span>{Math.round(progressPct)}%</span>
              </div>
              <div
                className="ptl-progress-bar"
                role="progressbar"
                aria-valuenow={Math.round(progressPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${Math.max(0, progressPct)}%` }} />
              </div>
              {progressPct === 0 && summary.weightTrendKg != null && summary.weightTrendKg > 0 && targetWeightKg < (currentWeightKg ?? 0) && (
                <p className="ptl-progress-hint">Moving away from target. Adjust plan or check-ins.</p>
              )}
            </div>
          )}

          {target.history.length > 1 && (
            <TargetHistory history={target.history} activeSetAt={target.setAt} />
          )}
        </div>
      </div>

      <TimelineScrubber
        range={range}
        phaseBands={phaseBands}
        weightSeries={weightSeries}
        weightProjection={weightProjection}
        events={events}
        targetWeightKg={targetWeightKg}
      />

      {latestWeeklyReview && filter === 'all' && (
        <SpotlightReview event={latestWeeklyReview} />
      )}

      <div className="ptl-toolbar">
        <div className="ptl-segment" role="tablist" aria-label="Filter timeline">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              className={`ptl-segment-btn${filter === f.key ? ' is-active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="ptl-body">
        {events.length === 0 ? (
          <p className="ptl-empty">
            No progress yet. Log weight, finish a week of tracking, or save your profile to begin.
          </p>
        ) : filtered.length === 0 ? (
          <p className="ptl-empty">Nothing in this view. Try another filter.</p>
        ) : (
          <>
            {grouped.map((group) => (
              <section key={group.key} className="ptl-group">
                <h3 className="ptl-group-label">{group.label}</h3>
                <div className="ptl-list">
                  {group.events.map((event) => (
                    <TimelineRow key={event.id} event={event} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function SpotlightReview({ event }: { event: ProfileTimelineEvent }) {
  return (
    <article className={`ptl-spotlight ptl-spotlight--${event.tone}`}>
      <div className="ptl-spotlight-label">Latest review</div>
      <h3 className="ptl-spotlight-title">{event.title}</h3>
      <p className="ptl-spotlight-copy">{event.summary}</p>
      {event.metrics.length > 0 && (
        <dl className="ptl-spotlight-stats">
          {event.metrics.map((m) => (
            <div key={`${m.label}-${m.value}`}>
              <dt>{m.label}</dt>
              <dd>{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Link to="/progress" className="ptl-spotlight-link">Read full review</Link>
    </article>
  );
}

function TimelineRow({ event }: { event: ProfileTimelineEvent }) {
  const { day, month } = splitDate(event.date);
  const rel = relativeDate(event.date);

  return (
    <article className={`ptl-row ptl-row--${event.type} ptl-row--${event.tone}`}>
      <div className="ptl-row-date" aria-hidden>
        <span className="ptl-row-day">{day}</span>
        <span className="ptl-row-mon">{month}</span>
      </div>

      <div className="ptl-row-main">
        <div className="ptl-row-top">
          <span className="ptl-row-kind">{TYPE_LABELS[event.type]}</span>
          {rel && <span className="ptl-row-rel">{rel}</span>}
        </div>
        <h4 className="ptl-row-title">{event.title}</h4>
        <p className="ptl-row-copy">{event.summary}</p>
        {event.metrics.length > 0 && (
          <dl className="ptl-row-stats">
            {event.metrics.map((m) => (
              <div key={`${m.label}-${m.value}`}>
                <dt>{m.label}</dt>
                <dd>{m.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {event.type === 'weekly_review' && (
        <Link to="/progress" className="ptl-row-go" aria-label="Open weekly review">
          →
        </Link>
      )}
    </article>
  );
}

function TargetHistory({
  history,
  activeSetAt,
}: {
  history: Array<{ date: string; weightKg: number; phaseType: string }>;
  activeSetAt: string | null;
}) {
  const activeDate = activeSetAt?.slice(0, 10);
  return (
    <div className="ptl-target-history">
      <p className="ptl-target-history-label">Target history</p>
      <ol className="ptl-target-history-list">
        {history.map((item) => (
          <li
            key={`${item.date}-${item.weightKg}`}
            className={item.date.slice(0, 10) === activeDate ? 'is-current' : undefined}
          >
            <time dateTime={item.date}>{formatShortDate(item.date)}</time>
            <span className="ptl-target-history-kg">{item.weightKg.toFixed(1)} kg</span>
            <span className="ptl-target-history-phase">{underscoreToSpace(item.phaseType)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function targetWasUpdated(target: ProfileTimelineTarget): boolean {
  if (!target.setAt || !target.lastUpdatedAt) return false;
  return target.lastUpdatedAt.slice(0, 10) !== target.setAt.slice(0, 10);
}

function groupByMonth(events: ProfileTimelineEvent[]) {
  const map = new Map<string, ProfileTimelineEvent[]>();
  for (const e of events) {
    const key = e.date.slice(0, 7);
    const bucket = map.get(key) ?? [];
    bucket.push(e);
    map.set(key, bucket);
  }
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, monthEvents]) => ({
      key,
      label: formatMonth(key),
      events: monthEvents,
    }));
}

function splitDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return {
    day: d.getDate(),
    month: d.toLocaleDateString(undefined, { month: 'short' }),
  };
}

function toGoalLabel(
  toTargetKg: number,
  targetWeightKg: number | null,
  currentWeightKg: number | null
): string {
  if (targetWeightKg == null || currentWeightKg == null) return 'To goal';
  if (toTargetKg > 0.05 && targetWeightKg < currentWeightKg) return 'To lose';
  if (toTargetKg < -0.05 && targetWeightKg > currentWeightKg) return 'To gain';
  return 'To goal';
}

function formatToGoal(
  toTargetKg: number,
  targetWeightKg: number | null,
  currentWeightKg: number | null
): string {
  const abs = Math.abs(toTargetKg).toFixed(1);
  if (targetWeightKg != null && currentWeightKg != null) {
    if (toTargetKg > 0.05 && targetWeightKg < currentWeightKg) return `${abs} kg`;
    if (toTargetKg < -0.05 && targetWeightKg > currentWeightKg) return `${abs} kg`;
    if (Math.abs(toTargetKg) <= 0.05) return 'At target';
  }
  return `${formatSigned(toTargetKg)} kg`;
}

function formatSigned(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
}

function formatDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatMonth(key: string): string {
  const d = new Date(`${key}-01T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function relativeDate(iso: string): string | null {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  const diffDays = Math.round((now.getTime() - d.getTime()) / 86_400_000);
  if (diffDays < 0) return null;
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 28) return `${Math.floor(diffDays / 7)}w ago`;
  return null;
}
