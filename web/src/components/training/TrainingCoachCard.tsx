import type { TrainingDashboardResponse, TrainingDayResponse } from '../../lib/api';
import { formatStrain, toNum } from '../../lib/format';
import { MacroBar } from '../MacroBar';
import { recoveryBand } from './utils';

export function trainingCoachPrefill(
  day: TrainingDayResponse,
  dashboard: TrainingDashboardResponse
): string {
  if (day.summary.strengthSessions > 0) {
    return `I logged ${day.summary.strengthSessions} lift${day.summary.strengthSessions === 1 ? '' : 's'} today (${day.summary.totalVolumeKg} kg). What should I prioritize next?`;
  }
  return dashboard.progressInsight;
}

export function TrainingCoachCard({
  day,
  dashboard,
}: {
  day: TrainingDayResponse;
  dashboard: TrainingDashboardResponse;
}) {
  const recoveryPct = toNum(day.load.recovery);
  const strainToday = toNum(day.load.strain);
  const band = recoveryPct != null ? recoveryBand(recoveryPct) : null;
  const { thisWeek, weeklyTarget } = dashboard;

  const recoveryLabel =
    recoveryPct != null
      ? `WHOOP ${Math.round(recoveryPct)}%`
      : band
        ? band.replace(/_/g, ' ')
        : 'Recovery n/a';

  return (
    <div className={`trn-coach-card${band ? ` trn-coach-${band}` : ''}`}>
      <div className="trn-coach-stats">
        {band && (
          <span className={`trn-coach-readiness trn-coach-readiness-${band}`}>
            {band === 'good' ? 'Recovered' : band === 'moderate' ? 'Moderate' : 'Recover'}
          </span>
        )}
        <span className={`trn-coach-recovery trn-coach-recovery-${band ?? 'moderate'}`}>
          {recoveryLabel}
        </span>
        {strainToday != null && (
          <span className="trn-coach-strain">Strain {formatStrain(strainToday)}</span>
        )}
      </div>

      <p className="trn-coach-insight">{dashboard.progressInsight}</p>

      {day.summary.activityCount > 0 ? (
        <p className="trn-coach-day">
          Selected day: {day.summary.activityCount} session{day.summary.activityCount === 1 ? '' : 's'}
          {day.summary.totalVolumeKg > 0 && ` · ${day.summary.totalVolumeKg.toLocaleString()} kg`}
          {day.summary.cardioMinutes > 0 && ` · ${day.summary.cardioMinutes} min cardio`}
        </p>
      ) : (
        <p className="trn-coach-fallback">No training sessions this day — log sets in Coach or expand the log panel below.</p>
      )}

      {weeklyTarget.volumeKgGoal != null && (
        <MacroBar
          label="Lifting volume this week"
          current={thisWeek.totalVolumeKg}
          target={weeklyTarget.volumeKgGoal}
          unit=" kg"
          color="var(--trn-accent, #3b82f6)"
          targetHint={weeklyTarget.volumeGoalNote}
          remaining={weeklyTarget.volumeKgRemaining ?? undefined}
          status={
            thisWeek.totalVolumeKg >= weeklyTarget.volumeKgGoal
              ? 'win'
              : thisWeek.totalVolumeKg > 0
                ? 'neutral'
                : undefined
          }
          statusLabel={
            thisWeek.totalVolumeKg >= weeklyTarget.volumeKgGoal ? 'At 4-wk baseline' : undefined
          }
        />
      )}
    </div>
  );
}
