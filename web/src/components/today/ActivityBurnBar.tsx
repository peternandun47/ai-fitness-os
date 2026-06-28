import type { CalorieBurnSummary } from '../../lib/api';
import { capitalizeWords } from '../training/utils';
import type { ActivityPace } from './activityPace';
import { formatActivityPaceSummary } from './activityPace';

export function ActivityBurnBar({
  activities,
  activityPace,
}: {
  activities: CalorieBurnSummary['activities'];
  activityPace: ActivityPace;
}) {
  const withCalories = activities.filter((a) => a.caloriesKcal > 0);
  const { activityLoggedKcal, activityNeededKcal, activityRemainingKcal } = activityPace;
  if (activityNeededKcal <= 0) return null;

  const scaleKcal = activityNeededKcal;
  const filledPct = Math.min(100, (activityLoggedKcal / scaleKcal) * 100);
  const remainderPct = Math.max(0, 100 - filledPct);
  const summary = formatActivityPaceSummary(activityPace);

  const ariaLabel = `${activityLoggedKcal.toLocaleString()} kilocalories from activities of ${activityNeededKcal.toLocaleString()} needed for burn target`;

  const hint =
    activityRemainingKcal > 0
      ? activityLoggedKcal > 0
        ? `${Math.round(filledPct)}% logged · ${activityRemainingKcal.toLocaleString()} kcal to go`
        : `${activityRemainingKcal.toLocaleString()} kcal toward burn target`
      : 'Activity target met';

  return (
    <div className="cal-burn-composition">
      <div className="cal-burn-composition-head">
        <span className="cal-burn-composition-label">Activity burn</span>
        <span className="cal-burn-composition-summary">{summary}</span>
      </div>
      <div
        className="cal-burn-stack cal-burn-stack-composition cal-burn-stack-activities cal-burn-stack-goal-deficit cal-burn-stack-interactive"
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
      >
        <span className="cal-burn-tip cal-burn-tip-overview">
          Activity calories logged toward your burn-target gap. NEAT+TEF is counted separately. Tap a segment for workout details.
        </span>
        {withCalories.map((a, i) => {
          const pct = (a.caloriesKcal / scaleKcal) * 100;
          const title = capitalizeWords(a.title);
          const tip =
            a.durationMin != null && a.durationMin > 0
              ? `${title} · ${a.caloriesKcal} kcal · ${a.durationMin} min`
              : `${title} · ${a.caloriesKcal} kcal`;

          return (
            <div
              key={a.id}
              className={`cal-burn-seg cal-burn-seg-activity cal-burn-tone-${i % 6}`}
              style={{ width: `${pct}%` }}
              tabIndex={0}
              role="button"
              aria-label={tip}
            >
              <span className="cal-burn-tip">{tip}</span>
            </div>
          );
        })}
        {remainderPct > 0 && (
          <div
            className="cal-burn-seg cal-burn-seg-goal-remainder"
            style={{ width: `${remainderPct}%` }}
            aria-hidden
          />
        )}
      </div>
      <div className="cal-burn-composition-foot">
        <span className="cal-burn-composition-scale">
          <span>0</span>
          <span>
            {activityLoggedKcal > 0 ? (
              <>
                <strong className="cal-burn-composition-logged">{activityLoggedKcal.toLocaleString()}</strong>
                <span className="cal-burn-composition-of"> / </span>
              </>
            ) : null}
            {activityNeededKcal.toLocaleString()} target
          </span>
        </span>
        <span className="cal-burn-composition-hint">{hint}</span>
      </div>
    </div>
  );
}

export function isWhoopStaleCycleNote(note: string | null | undefined): boolean {
  return Boolean(note?.toLowerCase().includes('previous cycle'));
}
