import { Link } from 'react-router-dom';
import type { WeeklyReviewResponse } from '../../lib/api';
import { Button } from '../ui/Button';
import { formatKcal } from './progress-utils';

export function ProgressInsightsPanel({
  review,
  onApprove,
  approving,
  disabled,
}: {
  review: WeeklyReviewResponse;
  onApprove: () => void;
  approving?: boolean;
  disabled?: boolean;
}) {
  const { wins, leaks, adjustment, proposedCalorieChange } = review.narrative;
  const hasWinsLeaks = wins.length > 0 || leaks.length > 0;
  const base = review.metrics.calorieTargetAvg;
  const changeLabel = `${proposedCalorieChange > 0 ? '+' : '−'}${formatKcal(Math.abs(proposedCalorieChange))} kcal/day`;
  const canPreview = typeof base === 'number' && base > 0 && base + proposedCalorieChange > 0;

  return (
    <section className="progress-insights-panel">
      <div className="progress-insights-head">
        <h3 className="progress-insights-title">Coach insights</h3>
        <Link to="/chat">Ask Coach</Link>
      </div>

      {hasWinsLeaks && (
        <div className="progress-wins-leaks">
          {wins.length > 0 && (
            <article className="progress-insight progress-insight--win">
              <span className="progress-insight-label">Wins</span>
              <ul className="progress-insight-list">
                {wins.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </article>
          )}
          {leaks.length > 0 && (
            <article className="progress-insight progress-insight--leak">
              <span className="progress-insight-label">What to watch</span>
              <ul className="progress-insight-list">
                {leaks.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </article>
          )}
        </div>
      )}

      <article className="progress-adjustment">
        <span className="progress-insight-label">Recommendation</span>
        <p>{adjustment}</p>
      </article>

      {review.approvedAt ? (
        <p className="progress-insights-desc">Adjustment applied.</p>
      ) : review.metrics.weekStartDate && proposedCalorieChange !== 0 && (
        <div className="progress-calorie-change">
          {canPreview && (
            <p className="progress-insights-desc">
              Base target would change from {formatKcal(base)} to <strong>{formatKcal(base + proposedCalorieChange)} kcal/day</strong>.
            </p>
          )}
          <Button
            variant="default"
            className="progress-apply-btn ui-btn-primary"
            onClick={onApprove}
            disabled={disabled || approving}
          >
            {approving ? 'Applying…' : `Apply ${changeLabel}`}
          </Button>
        </div>
      )}
    </section>
  );
}
