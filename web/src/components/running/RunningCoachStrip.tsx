import { Link } from 'react-router-dom';
import type { RunningCoachContext } from '../../lib/api';
import { formatStrain, toNum } from '../../lib/format';

const ACTION_CLASS: Record<NonNullable<RunningCoachContext['nextAction']>['kind'], string> = {
  rest: 'run-next-rest',
  easy: 'run-next-easy',
  quality: 'run-next-quality',
};

export function RunningCoachStrip({ coach }: { coach: RunningCoachContext }) {
  const recoveryPct = toNum(coach.whoopRecoveryPct);
  const strainToday = toNum(coach.strainToday);
  const next = coach.nextAction;

  const recoveryLabel =
    recoveryPct != null
      ? `WHOOP ${Math.round(recoveryPct)}%`
      : coach.recoveryBand.replace(/_/g, ' ');

  const prefill = next?.prefill
    ?? (coach.loadCaution
      ? 'My running volume jumped this week and recovery is low — should I back off?'
      : `Why did you recommend: ${coach.cardioRecommendation.slice(0, 120)}`);

  return (
    <section
      className={`run-coach-strip run-coach-${coach.recoveryBand}${coach.loadCaution ? ' run-coach-caution' : ''}`}
    >
      <div className="run-coach-head">
        <span className="run-coach-label">Coach</span>
        <span className="run-coach-recovery">{recoveryLabel}</span>
        {strainToday != null && (
          <span className="run-coach-strain">Strain {formatStrain(strainToday)}</span>
        )}
      </div>

      {next && (
        <div className={`run-next-action ${ACTION_CLASS[next.kind]}`}>
          <div className="run-next-copy">
            <span className="run-next-label">Suggested next</span>
            <strong className="run-next-title">{next.label}</strong>
            <p className="run-next-detail">{next.detail}</p>
          </div>
          <Link to="/chat" state={{ prefill: next.prefill }} className="run-next-cta">
            Ask coach →
          </Link>
        </div>
      )}

      <p className="run-coach-text">{coach.cardioRecommendation}</p>
      {coach.loadCaution && (
        <p className="run-coach-warning">Volume up sharply with low recovery — consider an easier week.</p>
      )}
      <div className="run-coach-foot">
        <span className="run-coach-cardio-meta">
          Cardio {coach.weeklyCardioMinutes} / {coach.weeklyCardioGoalMinutes} min this week
        </span>
        {!next && (
          <Link to="/chat" state={{ prefill }} className="run-coach-cta">
            Ask coach →
          </Link>
        )}
      </div>
    </section>
  );
}
