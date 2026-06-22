import { useEffect, useState } from 'react';
import { api, WeeklyReviewResponse } from '../lib/api';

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
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Progress</p>
          <h1 className="page-title">Weekly review</h1>
          <p className="page-subtitle">Trends and target adjustments from your ledger.</p>
        </div>
      </header>

      <div className="card">
        <div className="card-title">Bodyweight</div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input className="input" type="number" step="0.1" placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <button type="button" className="btn btn-primary" onClick={logWeight}>Save</button>
        </div>
      </div>

      {review && (
        <div className="card">
          <div className="card-title">This week</div>
          {typeof review.metrics.whoopRecoveryAvg === 'number' && (
            <div className="rec-item" style={{ marginBottom: '0.75rem' }}>
              <span className="rec-label">WHOOP recovery avg</span>
              <p>{review.metrics.whoopRecoveryAvg}%</p>
            </div>
          )}
          {typeof review.metrics.whoopStrainAvg === 'number' && (
            <div className="rec-item" style={{ marginBottom: '0.75rem' }}>
              <span className="rec-label">WHOOP strain avg</span>
              <p>{review.metrics.whoopStrainAvg}</p>
            </div>
          )}
          {typeof review.metrics.whoopSleepHoursAvg === 'number' && (
            <div className="rec-item" style={{ marginBottom: '0.75rem' }}>
              <span className="rec-label">Sleep avg</span>
              <p>{review.metrics.whoopSleepHoursAvg} h</p>
            </div>
          )}
          {typeof review.metrics.whoopHardSessionDays === 'number' && review.metrics.whoopHardSessionDays > 0 && (
            <div className="rec-item" style={{ marginBottom: '0.75rem' }}>
              <span className="rec-label">High-strain days</span>
              <p>{review.metrics.whoopHardSessionDays}</p>
            </div>
          )}
          <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{review.narrative.summary}</p>

          {review.narrative.wins.length > 0 && (
            <div className="rec-item" style={{ marginBottom: '0.5rem' }}>
              <span className="rec-label">Wins</span>
              <p>{review.narrative.wins.join(' · ')}</p>
            </div>
          )}

          {review.narrative.leaks.length > 0 && (
            <div className="rec-item" style={{ marginBottom: '0.5rem' }}>
              <span className="rec-label">Leaks</span>
              <p>{review.narrative.leaks.join(' · ')}</p>
            </div>
          )}

          <div className="rec-item">
            <span className="rec-label">Adjustment</span>
            <p>{review.narrative.adjustment}</p>
          </div>

          {review.narrative.proposedCalorieChange !== 0 && (
            <button type="button" className="btn btn-primary btn-block" onClick={approve}>
              Apply {review.narrative.proposedCalorieChange > 0 ? '+' : ''}{review.narrative.proposedCalorieChange} kcal
            </button>
          )}
        </div>
      )}

      {msg && <div className="alert alert-success">{msg}</div>}
    </>
  );
}
