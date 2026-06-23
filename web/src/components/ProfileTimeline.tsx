import { Link } from 'react-router-dom';
import type { ProfileTimelineResponse } from '../lib/api';

const TYPE_LABELS: Record<string, string> = {
  onboarding: 'Start',
  phase: 'Phase',
  weight: 'Weight',
  weekly_review: 'Week',
  target_change: 'Plan',
};

export function ProfileTimeline({ data }: { data: ProfileTimelineResponse }) {
  const { events, weightSeries, targetWeightKg, currentWeightKg, phaseType } = data;

  return (
    <section className="card profile-timeline-card">
      <div className="profile-timeline-head">
        <div>
          <h2 className="card-title" style={{ marginBottom: '0.35rem' }}>Progress timeline</h2>
          <p className="profile-timeline-sub">
            Weight, weekly reviews, and plan changes — newest first.
          </p>
        </div>
        <Link to="/progress" className="btn btn-outline btn-sm">Full weekly review</Link>
      </div>

      <div className="profile-timeline-stats">
        {currentWeightKg != null && (
          <div className="profile-timeline-stat">
            <span className="profile-timeline-stat-label">Current</span>
            <span className="profile-timeline-stat-value">{currentWeightKg.toFixed(1)} kg</span>
          </div>
        )}
        {targetWeightKg != null && (
          <div className="profile-timeline-stat">
            <span className="profile-timeline-stat-label">Target</span>
            <span className="profile-timeline-stat-value">{targetWeightKg.toFixed(1)} kg</span>
          </div>
        )}
        {phaseType && (
          <div className="profile-timeline-stat">
            <span className="profile-timeline-stat-label">Phase</span>
            <span className="profile-timeline-stat-value">{phaseType.replace(/_/g, ' ')}</span>
          </div>
        )}
      </div>

      {weightSeries.length > 1 && (
        <WeightSparkline series={weightSeries} targetKg={targetWeightKg} />
      )}

      {events.length === 0 ? (
        <p className="profile-timeline-empty">
          No progress events yet. Log weight, complete a week of tracking, or save your profile to start the timeline.
        </p>
      ) : (
        <ol className="profile-timeline">
          {events.map((event, i) => (
            <li key={event.id} className={`profile-timeline-item profile-timeline-${event.tone}`}>
              <div className="profile-timeline-rail">
                <span className={`profile-timeline-dot profile-timeline-dot-${event.type}`} />
                {i < events.length - 1 && <span className="profile-timeline-line" aria-hidden />}
              </div>
              <div className="profile-timeline-body">
                <div className="profile-timeline-meta">
                  <time className="profile-timeline-date" dateTime={event.date}>
                    {formatDate(event.date)}
                  </time>
                  <span className={`profile-timeline-type profile-timeline-type-${event.type}`}>
                    {TYPE_LABELS[event.type] ?? event.type}
                  </span>
                </div>
                <h3 className="profile-timeline-title">{event.title}</h3>
                <p className="profile-timeline-summary">{event.summary}</p>
                {event.metrics.length > 0 && (
                  <div className="profile-timeline-metrics">
                    {event.metrics.map((m) => (
                      <span key={`${m.label}-${m.value}`} className="profile-timeline-chip">
                        {m.label}: <strong>{m.value}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function WeightSparkline({
  series,
  targetKg,
}: {
  series: Array<{ date: string; kg: number }>;
  targetKg: number | null;
}) {
  const values = series.map((p) => p.kg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 100;
  const h = 36;
  const pad = 2;

  const points = series.map((p, i) => {
    const x = pad + (i / Math.max(series.length - 1, 1)) * (w - pad * 2);
    const y = pad + (1 - (p.kg - min) / range) * (h - pad * 2);
    return `${x},${y}`;
  });

  const targetY =
    targetKg != null && targetKg >= min && targetKg <= max
      ? pad + (1 - (targetKg - min) / range) * (h - pad * 2)
      : null;

  return (
    <div className="profile-weight-sparkline">
      <div className="profile-weight-sparkline-labels">
        <span>{max.toFixed(1)} kg</span>
        <span>Weight trend</span>
        <span>{min.toFixed(1)} kg</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="profile-weight-sparkline-svg" preserveAspectRatio="none">
        {targetY != null && (
          <line
            x1={pad}
            y1={targetY}
            x2={w - pad}
            y2={targetY}
            className="profile-weight-target-line"
          />
        )}
        <polyline points={points.join(' ')} className="profile-weight-line" />
      </svg>
      <div className="profile-weight-sparkline-range">
        <span>{series[0]?.date.slice(5)}</span>
        <span>{series[series.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

function formatDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
