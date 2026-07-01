import type { WeeklyReviewResponse } from '../../lib/api';
import { AiInsightCta } from '../ui/AiInsightCta';
import { formatWeekLabel } from './progress-utils';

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
  onLoadAi,
}: {
  review: WeeklyReviewResponse;
  narrativeLoading: boolean;
  onLoadAi: () => void;
}) {
  const m = review.metrics;
  const weekLabel = formatWeekLabel(typeof m.weekStartDate === 'string' ? m.weekStartDate : null);
  const hasWearables =
    typeof m.whoopRecoveryAvg === 'number' ||
    typeof m.whoopStrainAvg === 'number' ||
    typeof m.whoopSleepHoursAvg === 'number' ||
    (typeof m.whoopHardSessionDays === 'number' && m.whoopHardSessionDays > 0);

  return (
    <section className="progress-week-panel">
      <div className="progress-week-head">
        <div>
          <span className="progress-week-eyebrow">{weekLabel ?? 'This week'}</span>
          <h2 className="progress-week-title">Weekly review</h2>
        </div>
        {review.narrative.source === 'llm' && (
          <span className="progress-insight-ai-badge">AI coach</span>
        )}
      </div>

      <p className="progress-week-summary">{review.narrative.summary}</p>

      {review.narrative.source !== 'llm' && (
        <AiInsightCta
          loading={narrativeLoading}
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
