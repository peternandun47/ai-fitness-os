import type { CalorieBurnSummary } from '../../lib/api';
import { capitalizeWords } from '../training/utils';
import type { ActivityPace } from './activityPace';
import { formatActivityPaceSummary } from './activityPace';

function sourceTags(sources: string[]): string {
  return sources.map((s) => (s === 'whoop' ? 'WHOOP' : s === 'strava' ? 'Strava' : 'Logged')).join(' · ');
}

export function ActivityBurnBar({
  activities,
  activityPace,
}: {
  activities: CalorieBurnSummary['activities'];
  activityPace: ActivityPace;
}) {
  const withCalories = activities.filter((a) => a.caloriesKcal > 0);
  const { activityLoggedKcal, activityNeededKcal, activityRemainingKcal, burnTargetMet, burnOverKcal } =
    activityPace;
  if (activityNeededKcal <= 0 && activityLoggedKcal <= 0 && !burnTargetMet) return null;

  const barFillPct = Math.min(100, (activityLoggedKcal / Math.max(activityNeededKcal, 1)) * 100);
  const summary = formatActivityPaceSummary(activityPace);
  const activityOverKcal = activityLoggedKcal - activityNeededKcal;
  const targetMet = burnTargetMet || activityOverKcal > 40;
  const showRemainder = activityRemainingKcal > 0 && !targetMet;
  const overTarget = activityOverKcal > 40;

  const barTotalKcal = showRemainder
    ? activityLoggedKcal + activityRemainingKcal
    : Math.max(activityLoggedKcal, activityNeededKcal, 1);
  const targetMarkerPct =
    showRemainder || !overTarget
      ? 100
      : Math.min(100, (activityNeededKcal / Math.max(activityLoggedKcal, 1)) * 100);

  const ariaLabel = targetMet
    ? `Burn target met with ${activityLoggedKcal.toLocaleString()} kilocalories from activities`
    : `${activityLoggedKcal.toLocaleString()} kilocalories from activities of ${activityNeededKcal.toLocaleString()} needed for burn target`;

  const hint =
    activityOverKcal > 40
      ? `Activity target met · ${activityOverKcal.toLocaleString()} kcal over`
      : burnOverKcal != null && burnOverKcal > 40
        ? `Burn target met · ${burnOverKcal.toLocaleString()} kcal above plan`
        : burnTargetMet
          ? 'Burn target met for today'
          : activityRemainingKcal > 0
            ? activityLoggedKcal > 0
              ? `${Math.round(barFillPct)}% logged · ${activityRemainingKcal.toLocaleString()} kcal to go`
              : `${activityRemainingKcal.toLocaleString()} kcal toward burn target`
            : 'Activity target met';

  return (
    <div className="cal-burn-composition">
      <div className="cal-burn-composition-head">
        <span className="cal-burn-composition-label">Activity burn</span>
        <span className="cal-burn-composition-summary">{summary}</span>
      </div>
      <div
        className={`cal-burn-stack cal-burn-stack-composition cal-burn-stack-activities cal-burn-stack-goal-deficit cal-burn-stack-interactive${targetMet ? ' cal-burn-stack-target-met' : ''}${overTarget ? ' cal-burn-stack-over-target' : ''}`}
        role="img"
        aria-label={ariaLabel}
      >
        <div
          className="cal-burn-target-marker"
          style={
            targetMarkerPct >= 99.5
              ? { left: 'auto', right: 0, transform: 'none' }
              : { left: `${targetMarkerPct}%` }
          }
          aria-hidden
        />
        {withCalories.map((a, i) => (
          <div
            key={a.id}
            className={`cal-burn-seg cal-burn-seg-activity cal-burn-tone-${i % 6}`}
            style={{ flex: `${a.caloriesKcal} 1 0` }}
            tabIndex={0}
          >
            <div className="cal-burn-tip">
              <span className="cal-burn-tip-title">{capitalizeWords(a.title)}</span>
              <span className="cal-burn-tip-detail">
                {a.caloriesKcal.toLocaleString()} kcal
                {a.durationMin != null && a.durationMin > 0 ? ` · ${a.durationMin} min` : ''}
                {a.sources.length > 0 ? ` · ${sourceTags(a.sources)}` : ''}
              </span>
            </div>
          </div>
        ))}
        {showRemainder && (
          <div
            className="cal-burn-seg cal-burn-seg-goal-remainder"
            style={{ flex: `${activityRemainingKcal} 1 0` }}
            tabIndex={0}
          >
            <div className="cal-burn-tip">
              <span className="cal-burn-tip-title">To activity target</span>
              <span className="cal-burn-tip-detail">
                {activityRemainingKcal.toLocaleString()} kcal remaining
              </span>
            </div>
          </div>
        )}
      </div>
      <div className="cal-burn-composition-foot">
        <span className="cal-burn-composition-scale">
          <span>0</span>
          <span className="cal-burn-composition-scale-end">
            {activityLoggedKcal > 0 ? (
              <>
                <strong className="cal-burn-composition-logged">{activityLoggedKcal.toLocaleString()}</strong>
                <span className="cal-burn-composition-of"> / </span>
              </>
            ) : null}
            {activityNeededKcal.toLocaleString()} target
            <span className="cal-burn-composition-marker-label" aria-hidden>
              ◆ target
            </span>
          </span>
        </span>
        <span className={`cal-burn-composition-hint${targetMet ? ' cal-burn-composition-hint-met' : ''}`}>
          {hint}
        </span>
      </div>
    </div>
  );
}

export function isWhoopStaleCycleNote(note: string | null | undefined): boolean {
  return Boolean(note?.toLowerCase().includes('previous cycle'));
}
