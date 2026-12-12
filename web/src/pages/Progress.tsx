import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProfileTimelineResponse, type WeeklyReviewResponse } from '../lib/api';
import { ProfileTimeline } from '../components/ProfileTimeline';
import { ProgressInsightsPanel } from '../components/progress/ProgressInsightsPanel';
import { ProgressSummaryHero } from '../components/progress/ProgressSummaryHero';
import { ProgressWeekReview } from '../components/progress/ProgressWeekReview';
import { ProgressWeightCard } from '../components/progress/ProgressWeightCard';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { useFocusOnHash } from '../hooks/useFocusOnHash';

type Notice = { tone: 'success' | 'error'; text: string };

export default function ProgressPage() {
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [timeline, setTimeline] = useState<ProfileTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [timelineError, setTimelineError] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(true);
  const [reviewError, setReviewError] = useState(false);
  const [action, setAction] = useState<'weigh-in' | 'narrative' | 'approve' | null>(null);
  const [weight, setWeight] = useState('');
  const [weightNotice, setWeightNotice] = useState<Notice | null>(null);
  const [coachNotice, setCoachNotice] = useState<Notice | null>(null);

  const refreshTimeline = useCallback(async () => {
    setTimelineLoading(true);
    setTimelineError(false);
    try {
      setTimeline(await api.getProfileTimeline());
    } catch {
      setTimelineError(true);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  const refreshReview = useCallback(async () => {
    setReviewLoading(true);
    setReviewError(false);
    try {
      setReview(await api.getWeeklyReview());
    } catch {
      setReviewError(true);
    } finally {
      setReviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTimeline();
    void refreshReview();
  }, [refreshTimeline, refreshReview]);

  useFocusOnHash('progress-weigh-in', true);
  useFocusOnHash('progress-review', !!review);
  useFocusOnHash('progress-history', !!timeline);

  const logWeight = async () => {
    if (action || timelineLoading || reviewLoading) return;
    const kg = Number(weight);
    if (!Number.isFinite(kg) || kg <= 0) {
      setWeightNotice({ tone: 'error', text: 'Enter a weight greater than zero.' });
      return;
    }
    setAction('weigh-in');
    setWeightNotice(null);
    try {
      await api.logBodyweight(kg);
      setWeight('');
      setWeightNotice({ tone: 'success', text: `Saved ${kg.toLocaleString()} kg.` });
      await Promise.all([refreshTimeline(), refreshReview()]);
    } catch (error) {
      setWeightNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save your weigh-in.' });
    } finally {
      setAction(null);
    }
  };

  const loadAiNarrative = async () => {
    if (action || reviewLoading || reviewError) return;
    setAction('narrative');
    setCoachNotice(null);
    try {
      setReview(await api.getWeeklyReview({ narratives: true }));
    } catch {
      setCoachNotice({ tone: 'error', text: 'Could not generate the AI weekly review. Try again.' });
    } finally {
      setAction(null);
    }
  };

  const approve = async () => {
    if (!review?.metrics.weekStartDate || review.approvedAt || action || reviewLoading || reviewError || timelineLoading) return;
    setAction('approve');
    setCoachNotice(null);
    try {
      const result = await api.approveWeeklyReview(review.metrics.weekStartDate, review.narrative.proposedCalorieChange);
      setReview({
        ...review,
        approvedAt: result.approvedAt,
        metrics: { ...review.metrics, calorieTargetAvg: result.newCalories },
      });
      setCoachNotice({ tone: 'success', text: `Base calorie target updated to ${result.newCalories.toLocaleString()} kcal/day.` });
      await refreshTimeline();
    } catch (error) {
      setCoachNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not apply the calorie change.' });
    } finally {
      setAction(null);
    }
  };

  const recentLogs = timeline?.weightSeries.slice(-5).reverse() ?? [];
  const coachDisabled = !!action || reviewLoading || reviewError;

  return (
    <div className="ui-page progress-page">
      <PageHeader eyebrow="Your ledger" title="Progress" actions={<HeaderLink to="/profile">Edit profile</HeaderLink>} />

      <nav className="progress-jump-links" aria-label="Progress sections">
        <Link to="#progress-weigh-in">Log weigh-in</Link>
        <Link to="#progress-review">Weekly review</Link>
        <Link to="#progress-history">Timeline</Link>
      </nav>

      <div className="progress-overview">
        <div className="progress-trend-column">
          {timeline && <ProgressSummaryHero timeline={timeline} />}
          {timelineLoading && !timeline && <div className="ui-skeleton progress-timeline-skeleton" role="status" aria-label="Loading weight trend" />}
          {timelineError && (
            <LoadError title={timeline ? 'Showing the last synced trend' : 'Weight trend unavailable'}
              message="Your timeline could not load." onRetry={() => void refreshTimeline()} />
          )}
        </div>
        <ProgressWeightCard
          weight={weight}
          onWeightChange={setWeight}
          onLog={() => void logWeight()}
          logging={action === 'weigh-in'}
          disabled={!!action || timelineLoading || reviewLoading}
          latestWeight={timeline?.currentWeightKg ?? null}
          recentLogs={recentLogs}
          notice={weightNotice}
        />
      </div>

      <section className="progress-section" id="progress-review" tabIndex={-1} aria-labelledby="progress-review-title">
        <h2 id="progress-review-title">Weekly review</h2>
        {reviewLoading && !review && <div className="ui-skeleton progress-skeleton-panel" role="status" aria-label="Loading weekly review" />}
        {reviewError && (
          <LoadError title={review ? 'Showing the last weekly review' : 'Weekly review unavailable'}
            message="Your review could not load." onRetry={() => void refreshReview()} />
        )}
        {review && (
          <div className="progress-review-grid">
            <ProgressWeekReview review={review} narrativeLoading={action === 'narrative'} disabled={coachDisabled} onLoadAi={() => void loadAiNarrative()} />
            <ProgressInsightsPanel review={review} onApprove={() => void approve()} approving={action === 'approve'} disabled={coachDisabled || timelineLoading} />
          </div>
        )}
        {coachNotice && <Alert tone={coachNotice.tone}>{coachNotice.text}</Alert>}
      </section>

      <div id="progress-history" tabIndex={-1} className="progress-timeline-wrap">
        {timeline ? <ProfileTimeline data={timeline} headerAction={null} /> :
          <p className="progress-timeline-placeholder">{timelineLoading ? 'Loading timeline…' : 'Timeline unavailable.'}</p>}
      </div>
    </div>
  );
}
