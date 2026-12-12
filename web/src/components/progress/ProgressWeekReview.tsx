import type { WeeklyReviewResponse } from '../../lib/api';
import { AiInsightCta } from '../ui/AiInsightCta';
import { formatKcal, formatPercent, formatWeekLabel } from './progress-utils';

function WearableMetric({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: number;
  unit?: string;
  tone?: 'recovery' | 'strain';
}) {
  return (
    <div className={`progress-wearable-metric${tone ? ` progress-wearable-metric--${tone}` : ''}`}>
      <span className="progress-wearable-label">{label}</span>
      <p className="progress-wearable-value">
        {value}
        {unit && <span className="progress-wearable-unit">{unit}</span>}
      </p>
    </div>
  );
}

export function ProgressWeekReview({
  review,
  narrativeLoading,
  disabled,
  onLoadAi,
}: {
  review: WeeklyReviewResponse;
  narrativeLoading: boolean;
  disabled: boolean;
  onLoadAi: () => void;
}) {
  const m = review.metrics;
  const weekLabel = formatWeekLabel(typeof m.weekStartDate === 'string' ? m.weekStartDate : null);
  const averageCalories = typeof m.weeklyCalorieAvg === 'number' ? m.weeklyCalorieAvg : null;
  const baseCalories = typeof m.calorieTargetAvg === 'number' && m.calorieTargetAvg > 0 ? m.calorieTargetAvg : null;
  const proteinHitRate = averageCalories != null && typeof m.proteinHitRate === 'number' ? m.proteinHitRate : null;
  const hasWearables =
    typeof m.whoopRecoveryAvg === 'number' ||
    typeof m.whoopStrainAvg === 'number' ||
    typeof m.whoopSleepHoursAvg === 'number' ||
    (typeof m.whoopHardSessionDays === 'number' && m.whoopHardSessionDays > 0);

  return (
    <section className="progress-week-panel">
      <div className="progress-week-head">
        <div>
          <h3 className="progress-week-title">{weekLabel ?? 'This week'}</h3>
        </div>
        {review.narrative.source === 'llm' && (
          <span className="progress-insight-ai-badge">AI coach</span>
        )}
      </div>

      <dl className="progress-week-metrics">
        <div>
          <dt>Average intake</dt>
          <dd>{averageCalories != null ? `${formatKcal(averageCalories)} kcal` : '—'}</dd>
          <span>{baseCalories != null ? `Base target ${formatKcal(baseCalories)} kcal/day` : 'Per day tracked'}</span>
        </div>
        <div>
          <dt>Protein adherence</dt>
          <dd>{formatPercent(proteinHitRate)}</dd>
          <span>{proteinHitRate != null && typeof m.proteinHitDays === 'number'
            ? `${m.proteinHitDays} ${m.proteinHitDays === 1 ? 'day' : 'days'} at 90% of target or more`
            : 'No days tracked'}</span>
        </div>
      </dl>

      <p className="progress-week-summary">{review.narrative.summary}</p>

      {review.narrative.source !== 'llm' && (
        <AiInsightCta
          loading={narrativeLoading}
          disabled={disabled}
          onClick={onLoadAi}
          label="Get AI weekly review"
          className="progress-ai-cta"
        />
      )}

      {hasWearables && (
        <div className="progress-wearable-grid">
          {typeof m.whoopRecoveryAvg === 'number' && (
            <WearableMetric label="Recovery avg" value={m.whoopRecoveryAvg} unit="%" tone="recovery" />
          )}
          {typeof m.whoopStrainAvg === 'number' && (
            <WearableMetric label="Strain avg" value={m.whoopStrainAvg} tone="strain" />
          )}
          {typeof m.whoopSleepHoursAvg === 'number' && (
            <WearableMetric label="Sleep avg" value={m.whoopSleepHoursAvg} unit="h" />
          )}
          {typeof m.whoopHardSessionDays === 'number' && m.whoopHardSessionDays > 0 && (
            <WearableMetric label="High-strain days" value={m.whoopHardSessionDays} tone="strain" />
          )}
        </div>
      )}
    </section>
  );
}
