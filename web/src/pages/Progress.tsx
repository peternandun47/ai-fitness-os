import { useEffect, useState } from 'react';
import { api, WeeklyReviewResponse } from '../lib/api';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

export default function ProgressPage() {
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [weight, setWeight] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.getWeeklyReview().then(setReview).catch(console.error);
  }, []);

  const logWeight = async () => {
    const w = parseFloat(weight);
    if (isNaN(w)) return;
    await api.logBodyweight(w);
    setWeight('');
    setMsg('Weight logged.');
    api.getWeeklyReview().then(setReview);
  };

  const approve = async () => {
    if (!review) return;
    await api.approveWeeklyReview(review.metrics.weekStartDate as string, review.narrative.proposedCalorieChange);
    setMsg('Targets updated for next week.');
  };

  return (
    <div className="ui-page ui-page-utility progress-page">
      <PageHeader
        eyebrow="Progress"
        title="Weekly review"
        subtitle="Trends and target adjustments from your ledger."
      />

      <Panel title="Bodyweight">
        <div className="progress-weight-row">
          <input className="input" type="number" step="0.1" placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <button type="button" className="ui-btn ui-btn-primary" onClick={logWeight}>Save</button>
        </div>
      </Panel>

      {review && (
        <Panel title="This week" className="progress-hero-panel" accent="recovery">
          <div className="progress-metrics">
            {typeof review.metrics.whoopRecoveryAvg === 'number' && (
              <div className="progress-metric">
                <span className="progress-metric-label">Recovery avg</span>
                <span className="progress-metric-value ui-metric">{review.metrics.whoopRecoveryAvg}%</span>
              </div>
            )}
            {typeof review.metrics.whoopStrainAvg === 'number' && (
              <div className="progress-metric">
                <span className="progress-metric-label">Strain avg</span>
                <span className="progress-metric-value ui-metric">{review.metrics.whoopStrainAvg}</span>
              </div>
            )}
            {typeof review.metrics.whoopSleepHoursAvg === 'number' && (
              <div className="progress-metric">
                <span className="progress-metric-label">Sleep avg</span>
                <span className="progress-metric-value ui-metric">{review.metrics.whoopSleepHoursAvg} h</span>
              </div>
            )}
            {typeof review.metrics.whoopHardSessionDays === 'number' && review.metrics.whoopHardSessionDays > 0 && (
              <div className="progress-metric">
                <span className="progress-metric-label">High-strain days</span>
                <span className="progress-metric-value ui-metric">{review.metrics.whoopHardSessionDays}</span>
              </div>
            )}
          </div>

          <p className="progress-narrative">{review.narrative.summary}</p>

          {(review.narrative.wins.length > 0 || review.narrative.leaks.length > 0) && (
            <div className="progress-wins-leaks">
              {review.narrative.wins.length > 0 && (
                <Panel title="Wins">
                  <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>{review.narrative.wins.join(' · ')}</p>
                </Panel>
              )}
              {review.narrative.leaks.length > 0 && (
                <Panel title="Leaks">
                  <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>{review.narrative.leaks.join(' · ')}</p>
                </Panel>
              )}
            </div>
          )}

          <div className="rec-item">
            <span className="rec-label">Adjustment</span>
            <p>{review.narrative.adjustment}</p>
          </div>

          {review.narrative.proposedCalorieChange !== 0 && (
            <button type="button" className="ui-btn ui-btn-primary" style={{ width: '100%', marginTop: '1rem' }} onClick={approve}>
              Apply {review.narrative.proposedCalorieChange > 0 ? '+' : ''}{review.narrative.proposedCalorieChange} kcal
            </button>
          )}
        </Panel>
      )}

      {msg && <div className="alert alert-success">{msg}</div>}
    </div>
  );
}
