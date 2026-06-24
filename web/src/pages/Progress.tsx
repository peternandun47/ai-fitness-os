import { useEffect, useState } from 'react';
import { api, WeeklyReviewResponse } from '../lib/api';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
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

      {review && (
        <section className="progress-hero">
          <div className="progress-hero-copy">
            <span className="progress-hero-eyebrow">This week</span>
            <p className="progress-hero-headline">{review.narrative.summary}</p>
          </div>
          <div className="progress-hero-metrics">
            {typeof review.metrics.whoopRecoveryAvg === 'number' && (
              <div className="ui-hero-metric ui-hero-metric--recovery">
                <span className="ui-hero-metric-label">Recovery avg</span>
                <div className="ui-hero-metric-value-row">
                  <span className="ui-hero-metric-value ui-metric">{review.metrics.whoopRecoveryAvg}</span>
                  <span className="ui-hero-metric-unit">%</span>
                </div>
              </div>
            )}
            {typeof review.metrics.whoopStrainAvg === 'number' && (
              <div className="ui-hero-metric ui-hero-metric--strain">
                <span className="ui-hero-metric-label">Strain avg</span>
                <div className="ui-hero-metric-value-row">
                  <span className="ui-hero-metric-value ui-metric">{review.metrics.whoopStrainAvg}</span>
                </div>
              </div>
            )}
            {typeof review.metrics.whoopSleepHoursAvg === 'number' && (
              <div className="ui-hero-metric">
                <span className="ui-hero-metric-label">Sleep avg</span>
                <div className="ui-hero-metric-value-row">
                  <span className="ui-hero-metric-value ui-metric">{review.metrics.whoopSleepHoursAvg}</span>
                  <span className="ui-hero-metric-unit">h</span>
                </div>
              </div>
            )}
            {typeof review.metrics.whoopHardSessionDays === 'number' && review.metrics.whoopHardSessionDays > 0 && (
              <div className="ui-hero-metric ui-hero-metric--strain">
                <span className="ui-hero-metric-label">High-strain days</span>
                <div className="ui-hero-metric-value-row">
                  <span className="ui-hero-metric-value ui-metric">{review.metrics.whoopHardSessionDays}</span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <Panel title="Bodyweight">
        <div className="progress-weight-row">
          <input className="ui-input input" type="number" step="0.1" placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <Button variant="primary" onClick={logWeight}>Save</Button>
        </div>
      </Panel>

      {review && (
        <Panel title="Insights" accent="coach">
          {(review.narrative.wins.length > 0 || review.narrative.leaks.length > 0) && (
            <div className="progress-wins-leaks">
              {review.narrative.wins.length > 0 && (
                <div className="progress-insight progress-insight--win">
                  <span className="progress-insight-label">Wins</span>
                  <p>{review.narrative.wins.join(' · ')}</p>
                </div>
              )}
              {review.narrative.leaks.length > 0 && (
                <div className="progress-insight progress-insight--leak">
                  <span className="progress-insight-label">Leaks</span>
                  <p>{review.narrative.leaks.join(' · ')}</p>
                </div>
              )}
            </div>
          )}

          <div className="progress-adjustment">
            <span className="progress-insight-label">Adjustment</span>
            <p>{review.narrative.adjustment}</p>
          </div>

          {review.narrative.proposedCalorieChange !== 0 && (
            <Button variant="primary" className="ui-btn-block" style={{ marginTop: '1rem' }} onClick={approve}>
              Apply {review.narrative.proposedCalorieChange > 0 ? '+' : ''}{review.narrative.proposedCalorieChange} kcal
            </Button>
          )}
        </Panel>
      )}

      {msg && <Alert tone="success">{msg}</Alert>}
    </div>
  );
}
