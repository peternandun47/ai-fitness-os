import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { capitalizeWords } from '../training/utils';

function formatDelta(burn: number, eaten: number): string {
  const delta = burn - eaten;
  if (delta > 0) return `${delta.toLocaleString()} kcal deficit`;
  if (delta < 0) return `${Math.abs(delta).toLocaleString()} kcal surplus`;
  return 'even';
}

function buildProjection(burn: CalorieBurnSummary) {
  const proj = burn.projection;
  if (!proj) return null;
  const baseline = proj.baselineProjectedKcal;
  const activities = burn.activitiesTotalKcal;
  const total = baseline + activities;
  if (total <= 0) return null;
  return {
    baseline,
    activities,
    total,
    dayProgressPct: Math.round(proj.dayProgress * 100),
  };
}

function BurnTimeline({
  now,
  projected,
  dayProgressPct,
}: {
  now: number;
  projected: number;
  dayProgressPct: number;
}) {
  const nowPct = Math.min(100, Math.round((now / projected) * 100));
  const remainingPct = 100 - nowPct;

  return (
    <div className="cal-burn-timeline">
      <div
        className="cal-burn-timeline-track"
        role="img"
        aria-label={`${now.toLocaleString()} kilocalories burned so far of about ${projected.toLocaleString()} projected by midnight`}
      >
        <div className="cal-burn-timeline-now" style={{ width: `${nowPct}%` }} />
        {remainingPct > 0 && (
          <div className="cal-burn-timeline-remaining" style={{ width: `${remainingPct}%` }} />
        )}
      </div>
      <div className="cal-burn-timeline-labels">
        <span>0</span>
        <span className="cal-burn-timeline-now-label">{now.toLocaleString()} now</span>
        <span>~{projected.toLocaleString()} tonight</span>
      </div>
      <p className="cal-burn-timeline-hint">{dayProgressPct}% of your day elapsed · dashed = estimated resting burn to midnight</p>
    </div>
  );
}

function ProjectedComposition({
  baseline,
  activities,
  total,
}: {
  baseline: number;
  activities: number;
  total: number;
}) {
  const baselinePct = (baseline / total) * 100;
  const activitiesPct = (activities / total) * 100;

  return (
    <div className="cal-burn-composition">
      <span className="cal-burn-composition-label">Tonight&apos;s estimate splits as</span>
      <div
        className="cal-burn-stack cal-burn-stack-composition"
        role="img"
        aria-label={`About ${baseline.toLocaleString()} kilocalories resting plus ${activities.toLocaleString()} from activities`}
      >
        <div className="cal-burn-seg cal-burn-seg-baseline" style={{ width: `${baselinePct}%` }} />
        {activities > 0 && (
          <div className="cal-burn-seg cal-burn-seg-activities-total" style={{ width: `${activitiesPct}%` }} />
        )}
      </div>
      <div className="cal-burn-projection-legend">
        <span className="cal-burn-legend cal-burn-legend-baseline">
          Resting <strong>~{baseline.toLocaleString()}</strong>
        </span>
        {activities > 0 && (
          <span className="cal-burn-legend cal-burn-legend-activity">
            Activities <strong>{activities.toLocaleString()}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

function ActivityList({ burn }: { burn: CalorieBurnSummary }) {
  if (burn.activities.length === 0) return null;

  return (
    <ul className="cal-burn-activity-list">
      {burn.activities.map((a) => (
        <li key={a.id} className="cal-burn-activity-item">
          <span className="cal-burn-activity-name">{capitalizeWords(a.title)}</span>
          <span className="cal-burn-activity-kcal">{a.caloriesKcal} kcal</span>
          {a.durationMin != null && a.durationMin > 0 && (
            <span className="cal-burn-activity-meta">{a.durationMin} min</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CalorieBurnBreakdown({
  burn,
  energyBalance,
}: {
  burn: CalorieBurnSummary;
  energyBalance: EnergyBalance;
}) {
  const hasWhoop = burn.whoopConnected;
  const hasActivities = burn.activities.length > 0;
  if (!hasWhoop && !hasActivities) return null;

  const eaten = energyBalance.caloriesEaten;
  const whoopNow = burn.whoopTotalKcal;
  const projection = buildProjection(burn);
  const deficitNow = whoopNow != null ? formatDelta(whoopNow, eaten) : null;
  const deficitProjected =
    projection != null ? formatDelta(projection.total, eaten) : null;

  return (
    <div className="cal-burn cal-burn-simple">
      <div className="cal-burn-summary">
        <div className="cal-burn-summary-block">
          <span className="cal-burn-summary-label">Burn so far</span>
          <strong className="cal-burn-summary-value">
            {whoopNow != null ? whoopNow.toLocaleString() : '—'}{' '}
            <span className="cal-burn-summary-unit">kcal</span>
          </strong>
          <p className="cal-burn-summary-detail">
            {eaten.toLocaleString()} eaten
            {deficitNow != null && (
              <>
                {' '}
                · <span className="cal-burn-summary-emphasis">{deficitNow}</span>
              </>
            )}
          </p>
        </div>

        {projection != null && (
          <div className="cal-burn-summary-block cal-burn-summary-block-projected">
            <span className="cal-burn-summary-label">Projected tonight</span>
            <strong className="cal-burn-summary-value cal-burn-summary-value-projected">
              ~{projection.total.toLocaleString()}{' '}
              <span className="cal-burn-summary-unit">kcal</span>
            </strong>
            <p className="cal-burn-summary-detail">
              {deficitProjected != null && (
                <>
                  <span className="cal-burn-summary-emphasis">~{deficitProjected}</span> if you stop eating
                </>
              )}
            </p>
          </div>
        )}
      </div>

      {whoopNow != null && projection != null && (
        <BurnTimeline
          now={whoopNow}
          projected={projection.total}
          dayProgressPct={projection.dayProgressPct}
        />
      )}

      {projection != null && (
        <ProjectedComposition
          baseline={projection.baseline}
          activities={projection.activities}
          total={projection.total}
        />
      )}

      <ActivityList burn={burn} />

      {burn.activitiesWithoutCalories > 0 && (
        <p className="cal-burn-foot">
          {burn.activitiesWithoutCalories} logged{' '}
          {burn.activitiesWithoutCalories === 1 ? 'activity' : 'activities'} without calorie data.
        </p>
      )}

      {!hasActivities && hasWhoop && whoopNow != null && (
        <p className="cal-burn-empty">No activities with calorie data yet today.</p>
      )}

      {burn.note && <p className="cal-burn-note">{burn.note}</p>}
    </div>
  );
}
