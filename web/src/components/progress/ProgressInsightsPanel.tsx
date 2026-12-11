import type { WeeklyReviewResponse } from '../../lib/api';
import { Button } from '../ui/Button';

export function ProgressInsightsPanel({
  review,
  onApprove,
  approving,
}: {
  review: WeeklyReviewResponse;
  onApprove: () => void;
  approving?: boolean;
}) {
  const { wins, leaks, adjustment, proposedCalorieChange } = review.narrative;
  const hasWinsLeaks = wins.length > 0 || leaks.length > 0;

  return (
    <section className="progress-insights-panel">
      <div className="progress-insights-head">
        <h2 className="progress-insights-title">Coach insights</h2>
        <p className="progress-insights-desc">What worked, what leaked, and what to adjust next.</p>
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
              <span className="progress-insight-label">Leaks</span>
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
        <span className="progress-insight-label">Adjustment</span>
        <p>{adjustment}</p>
      </article>

      {review.approvedAt ? (
        <p className="progress-insights-desc">Adjustment applied.</p>
      ) : review.metrics.weekStartDate && proposedCalorieChange !== 0 && (
        <Button
          variant="default"
          className="progress-apply-btn ui-btn-primary ui-btn-block"
          onClick={onApprove}
          disabled={approving}
        >
          {approving
            ? 'Applying…'
            : `Apply ${proposedCalorieChange > 0 ? '+' : ''}${proposedCalorieChange} kcal`}
        </Button>
      )}
    </section>
  );
}
