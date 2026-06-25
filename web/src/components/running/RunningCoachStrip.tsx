import type { RunningCoachContext } from '../../lib/api';
import { formatStrain, toNum } from '../../lib/format';
import { MacroBar } from '../MacroBar';

const ACTION_CLASS: Record<NonNullable<RunningCoachContext['nextAction']>['kind'], string> = {
  rest: 'run-next-rest',
  easy: 'run-next-easy',
  quality: 'run-next-quality',
};

const READINESS_LABEL: Record<RunningCoachContext['readiness'], string> = {
  push: 'Push',
  cap: 'Cap intensity',
  recover: 'Recover',
};

export function coachChatPrefill(coach: RunningCoachContext): string {
  return (
    coach.nextAction?.prefill ??
    (coach.loadCaution
      ? 'My running volume jumped this week and recovery is low. Should I back off?'
      : 'How is my running volume this week vs last week?')
  );
}

export function RunningCoachCard({
  coach,
  minutesGoalNote,
}: {
  coach: RunningCoachContext;
  minutesGoalNote?: string;
}) {
  const recoveryPct = toNum(coach.whoopRecoveryPct);
  const strainToday = toNum(coach.strainToday);
  const next = coach.nextAction;

  const recoveryLabel =
    recoveryPct != null
      ? `WHOOP ${Math.round(recoveryPct)}%`
      : coach.recoveryBand.replace(/_/g, ' ');

  const cardioOver = coach.weeklyCardioMinutes > coach.weeklyCardioGoalMinutes;
  const cardioOverBy = cardioOver
    ? coach.weeklyCardioMinutes - coach.weeklyCardioGoalMinutes
    : 0;
  const cardioRemaining = Math.max(0, coach.weeklyCardioGoalMinutes - coach.weeklyCardioMinutes);

  return (
    <div
      className={`run-coach-card run-coach-${coach.recoveryBand}${coach.loadCaution ? ' run-coach-caution' : ''}`}
    >
      <div className="run-coach-stats">
        <span className={`run-coach-readiness run-coach-readiness-${coach.readiness}`}>
          {READINESS_LABEL[coach.readiness]}
        </span>
        <span className={`run-coach-recovery run-coach-recovery-${coach.recoveryBand}`}>
          {recoveryLabel}
        </span>
        {strainToday != null && (
          <span className="run-coach-strain">Strain {formatStrain(strainToday)}</span>
        )}
      </div>

      {next ? (
        <div className={`run-next-action ${ACTION_CLASS[next.kind]}`}>
          <div className="run-next-copy">
            <span className="run-next-label">Suggested next</span>
            <strong className="run-next-title">{next.label}</strong>
            <p className="run-next-detail">{next.detail}</p>
          </div>
        </div>
      ) : (
        <p className="run-coach-fallback">Sync WHOOP or log training for a run-specific suggestion.</p>
      )}

      <div className="run-coach-fuel">
        <span>{coach.caloriesRemaining} kcal left</span>
        <span>{coach.proteinRemaining}g protein left</span>
      </div>

      {coach.loadCaution && (
        <p className="run-coach-warning">Volume up sharply with low recovery. Consider an easier week.</p>
      )}

      <MacroBar
        label="Run + walk this week"
        current={coach.weeklyCardioMinutes}
        target={coach.weeklyCardioGoalMinutes}
        unit=" min"
        color="var(--metric-cardio)"
        targetHint={minutesGoalNote ?? 'Baseline from profile sports, not a goal you set'}
        remaining={cardioOver ? undefined : cardioRemaining}
        status={cardioOver ? 'over' : cardioRemaining === 0 && coach.weeklyCardioMinutes > 0 ? 'win' : 'neutral'}
        statusLabel={
          cardioOver
            ? `${cardioOverBy} min over baseline`
            : cardioRemaining === 0 && coach.weeklyCardioMinutes > 0
              ? 'At baseline'
              : undefined
        }
      />
    </div>
  );
}

/** @deprecated Use RunningCoachCard inside Panel */
export function RunningCoachStrip({ coach }: { coach: RunningCoachContext }) {
  return <RunningCoachCard coach={coach} />;
}
