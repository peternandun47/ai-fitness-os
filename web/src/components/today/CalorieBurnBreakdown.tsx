import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { ActivityBurnBar, isWhoopStaleCycleNote } from './ActivityBurnBar';
import { computeActivityPace } from './activityPace';
import { GoalEnergyTargets } from './GoalEnergyTargets';

export function CalorieBurnBreakdown({
  burn,
  energyBalance,
}: {
  burn: CalorieBurnSummary;
  energyBalance: EnergyBalance;
}) {
  const hasWhoop = burn.whoopConnected;
  const hasActivities = burn.activities.length > 0;
  const activityPace = computeActivityPace(energyBalance, burn);
  const burnSurplus = energyBalance.goal?.burnSurplusKcal;
  const whoopNow = burn.whoopTotalKcal;
  const hasGoal = energyBalance.goal != null;

  const foot =
    burn.activitiesWithoutCalories > 0 ? (
      <p className="cal-burn-foot">
        {burn.activitiesWithoutCalories} logged{' '}
        {burn.activitiesWithoutCalories === 1 ? 'activity' : 'activities'} without calorie data.
      </p>
    ) : null;

  const empty =
    activityPace == null && !hasActivities && hasWhoop && whoopNow != null ? (
      <p className="cal-burn-empty">No activities with calorie data yet today.</p>
    ) : null;

  const note =
    burn.note && !isWhoopStaleCycleNote(burn.note) ? (
      <p className="cal-burn-note">{burn.note}</p>
    ) : null;

  if (!hasWhoop && !hasActivities && !hasGoal) return null;
  if (activityPace == null && !foot && !empty && !note && !hasGoal) return null;

  return (
    <div className="cal-burn cal-burn-simple">
      {burnSurplus != null && burnSurplus > 40 && (
        <p className="cal-burn-surplus-banner">
          Burn target met · {burnSurplus.toLocaleString()} kcal above plan
        </p>
      )}
      {hasGoal && (
        <GoalEnergyTargets
          balance={energyBalance}
          burn={burn}
          omitBurnHint={activityPace != null}
        />
      )}
      {activityPace != null && (
        <ActivityBurnBar activities={burn.activities} activityPace={activityPace} />
      )}
      {foot}
      {empty}
      {note}
    </div>
  );
}
