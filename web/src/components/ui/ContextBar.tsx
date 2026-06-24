import { Link } from 'react-router-dom';
import { ProgressRing } from '../ProgressRing';
import { VerdictBadge } from './HeroSurface';
import type { TodayResponse } from '../../lib/api';
import { formatStrain } from '../../lib/format';

export function ContextBar({ today }: { today: TodayResponse }) {
  const recovery = today.readiness.whoopRecoveryPct ?? today.wearable.recoveryScore ?? null;
  const strain = today.load.strainToday ?? today.wearable.strainScore ?? null;
  const strainMax = today.whoopScales.strainMax;

  const chips = (
    <div className="coach-context-chips">
      <span className="coach-context-chip coach-context-chip-cal">
        {today.nutrition.caloriesRemaining} kcal
      </span>
      <span className="coach-context-chip coach-context-chip-pro">
        {today.nutrition.proteinRemaining}g pro
      </span>
      <span className="coach-context-chip coach-context-chip-rec">
        {recovery != null ? `${recovery}% rec` : 'rec n/a'}
      </span>
      {strain != null && (
        <span className="coach-context-chip">
          {formatStrain(strain)} strain
        </span>
      )}
    </div>
  );

  return (
    <Link to="/today" className="coach-context-bar" title="View Today dashboard">
      <div className="coach-context-rings">
        <ProgressRing
          label=""
          current={today.nutrition.caloriesEaten}
          target={today.nutrition.caloriesTarget}
          unit=""
          color="var(--metric-calories)"
          size="xs"
          centerMode="remaining"
          centerText={`${today.nutrition.caloriesRemaining}`}
          hideLabel
        />
        <ProgressRing
          label=""
          current={today.nutrition.proteinEaten}
          target={today.nutrition.proteinTarget}
          unit=""
          color="var(--metric-protein)"
          size="xs"
          centerMode="remaining"
          centerText={`${today.nutrition.proteinRemaining}`}
          hideLabel
        />
        <ProgressRing
          label=""
          current={recovery ?? 0}
          target={100}
          unit=""
          color="var(--metric-recovery)"
          size="xs"
          centerMode="current"
          centerText={recovery != null ? `${recovery}` : '—'}
          hideLabel
        />
        <ProgressRing
          label=""
          current={strain ?? 0}
          target={strainMax}
          unit=""
          color="var(--metric-strain)"
          size="xs"
          centerMode="current"
          centerText={strain != null ? formatStrain(strain) : '—'}
          hideLabel
        />
      </div>
      <div className="coach-context-divider" aria-hidden />
      <VerdictBadge verdict={today.verdict} small />
      {chips}
    </Link>
  );
}
