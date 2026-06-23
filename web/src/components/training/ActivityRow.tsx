import type { CSSProperties } from 'react';
import { IconActivity, IconLift, IconRide, IconRun, IconWalk } from '../Icons';
import type { TrainingActivityDetail } from '../../lib/api';
import {
  activityStats,
  capitalizeWords,
  formatPace,
  sourceLabel,
} from './utils';
import { LiftSetList } from './LiftSetList';
import { MetricPill } from './MetricPill';

function ActivityIcon({ activity }: { activity: TrainingActivityDetail }) {
  const sport = (activity.cardio?.sport ?? activity.title ?? activity.whoop?.type ?? '').toLowerCase();
  if (activity.kind === 'strength') return <IconLift />;
  if (sport.includes('run') || sport.includes('jog')) return <IconRun />;
  if (sport.includes('ride') || sport.includes('bike') || sport.includes('cycl')) return <IconRide />;
  if (sport.includes('walk') || sport.includes('hike')) return <IconWalk />;
  return <IconActivity />;
}

export function ActivityRow({
  activity,
  expanded,
  onToggle,
  index,
}: {
  activity: TrainingActivityDetail;
  expanded: boolean;
  onToggle: () => void;
  index: number;
}) {
  const hasLifts = (activity.workout?.exercises.length ?? 0) > 0;
  const stats = activityStats(activity);
  const title = capitalizeWords(activity.title);

  const extraMetrics = [
    activity.cardio?.avgPaceMinPerKm != null && { label: 'Pace', value: formatPace(activity.cardio.avgPaceMinPerKm) },
    activity.cardio?.avgSpeedKmh != null && { label: 'Speed', value: `${activity.cardio.avgSpeedKmh} km/h` },
    activity.cardio?.elevationM != null && activity.cardio.elevationM > 0 && { label: 'Elev', value: `${activity.cardio.elevationM} m` },
    activity.cardio?.relativeEffort != null && { label: 'Effort', value: String(Math.round(activity.cardio.relativeEffort)) },
    activity.cardio?.avgWatts != null && { label: 'Power', value: `${Math.round(activity.cardio.avgWatts)} W` },
    activity.whoop?.maxHr != null && activity.cardio?.maxHr == null && { label: 'Max HR', value: `${Math.round(activity.whoop.maxHr)} bpm` },
  ].filter(Boolean) as Array<{ label: string; value: string }>;

  const expandable = hasLifts || extraMetrics.length > 0;

  return (
    <li
      className={`trn-row trn-row-${activity.kind}`}
      style={{ '--trn-stagger': `${index * 30}ms` } as CSSProperties}
    >
      <div className="trn-row-time">
        {stats.time ? (
          <span className="trn-row-clock">{stats.time}</span>
        ) : (
          <span className="trn-row-clock trn-row-clock-empty">·</span>
        )}
      </div>

      <article className="trn-row-card">
        <button
          type="button"
          className="trn-row-summary"
          onClick={expandable ? onToggle : undefined}
          aria-expanded={expandable ? expanded : undefined}
          disabled={!expandable}
        >
          <div className={`trn-row-icon trn-row-icon-${activity.kind}`}>
            <ActivityIcon activity={activity} />
          </div>

          <div className="trn-row-body">
            <div className="trn-row-title-line">
              <h3 className="trn-row-name">{title}</h3>
              <div className="activity-sources">
                {activity.sources.map((s) => (
                  <span key={s} className={`activity-source activity-source-${s}`}>
                    {sourceLabel(s)}
                  </span>
                ))}
              </div>
            </div>

            <div className="trn-row-pills">
              {stats.duration != null && stats.duration > 0 && (
                <MetricPill>{stats.duration} min</MetricPill>
              )}
              {stats.distance != null && stats.distance > 0 && (
                <MetricPill>{stats.distance} km</MetricPill>
              )}
              {stats.strain != null && (
                <MetricPill tone="strain">S {stats.strain.toFixed(1)}</MetricPill>
              )}
              {stats.hr != null && (
                <MetricPill>{Math.round(stats.hr)} bpm</MetricPill>
              )}
              {stats.kcal != null && (
                <MetricPill>{Math.round(stats.kcal)} kcal</MetricPill>
              )}
            </div>

            {activity.kind === 'strength' && (
              <>
                {activity.meta && <p className="trn-row-sub">{activity.meta}</p>}
                {(activity.workout?.rawText?.trim() || (activity.sources.includes('whoop') && activity.detail)) && (
                  <p className="trn-row-note">
                    {activity.workout?.rawText?.trim() || activity.detail}
                  </p>
                )}
              </>
            )}

            {activity.kind === 'cardio' && activity.workout?.rawText?.trim() && (
              <p className="trn-row-note">{activity.workout.rawText.trim()}</p>
            )}
          </div>

          {expandable && (
            <span className={`trn-row-chevron${expanded ? ' trn-row-chevron-open' : ''}`} aria-hidden>
              ›
            </span>
          )}
        </button>

        {expanded && hasLifts && activity.workout && (
          <div className="trn-row-expand">
            <LiftSetList exercises={activity.workout.exercises} rawText={activity.workout.rawText} />
          </div>
        )}

        {expanded && extraMetrics.length > 0 && (
          <div className="trn-row-expand">
            <div className="trn-extra-stats">
              {extraMetrics.map((m) => (
                <span key={m.label} className="trn-extra-stat">
                  <span className="trn-extra-label">{m.label}</span>
                  {m.value}
                </span>
              ))}
            </div>
          </div>
        )}
      </article>
    </li>
  );
}
