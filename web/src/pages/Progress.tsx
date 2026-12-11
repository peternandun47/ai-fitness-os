import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type ProfileTimelineResponse,
  type WeeklyReviewResponse,
} from '../lib/api';
import { ProfileTimeline } from '../components/ProfileTimeline';
import { ProgressInsightsPanel } from '../components/progress/ProgressInsightsPanel';
import { ProgressSummaryHero } from '../components/progress/ProgressSummaryHero';
import { ProgressWeekReview } from '../components/progress/ProgressWeekReview';
import { ProgressWeightCard } from '../components/progress/ProgressWeightCard';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';

function metricNum(metrics: WeeklyReviewResponse['metrics'], key: string): number | null {
  const v = metrics[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export default function ProgressPage() {
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [timeline, setTimeline] = useState<ProfileTimelineResponse | null>(null);
  const [currentWeightKg, setCurrentWeightKg] = useState<number | null>(null);
  const [weightLoggedAt, setWeightLoggedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [narrativeLoading, setNarrativeLoading] = useState(false);
  const [loggingWeight, setLoggingWeight] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [weight, setWeight] = useState('');
  const [msg, setMsg] = useState('');
  const [msgTone, setMsgTone] = useState<'success' | 'error'>('success');

  const loadReview = useCallback(async (opts?: { narratives?: boolean }) => {
    return api.getWeeklyReview(opts);
  }, []);

  const loadContext = useCallback(async () => {
    const [reviewData, timelineData, profileData] = await Promise.all([
      loadReview(),
      api.getProfileTimeline(),
      api.getProfile(),
    ]);
    setReview(reviewData);
    setTimeline(timelineData);
    if (profileData.snapshot) {
      setCurrentWeightKg(profileData.snapshot.body.weightKg);
      setWeightLoggedAt(profileData.snapshot.body.weightLoggedAt);
    }
  }, [loadReview]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setLoading(true);
      setError('');
      try {
        await loadContext();
      } catch (e) {
        if (!cancelled) setError(String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadContext, retry]);

  const loadAiNarrative = async () => {
    setNarrativeLoading(true);
    try {
      setReview(await loadReview({ narratives: true }));
    } catch {
      setMsgTone('error');
      setMsg('Could not enhance the weekly review. Try again.');
    } finally {
      setNarrativeLoading(false);
    }
  };

  const logWeight = async () => {
    if (loggingWeight) return;
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) {
      setMsgTone('error');
      setMsg('Enter a valid weight in kg.');
      return;
    }
    setLoggingWeight(true);
    setMsg('');
    try {
      await api.logBodyweight(w);
      setWeight('');
      setMsgTone('success');
      setMsg('Weight logged.');
      await loadContext().catch(() => {
        setError('Your weight was saved. The dashboard could not refresh.');
      });
    } catch (e) {
      setMsgTone('error');
      setMsg(String(e));
    } finally {
      setLoggingWeight(false);
    }
  };

  const approve = async () => {
    if (!review?.metrics.weekStartDate || review.approvedAt || approving) return;
    setApproving(true);
    setMsg('');
    try {
      const result = await api.approveWeeklyReview(
        review.metrics.weekStartDate,
        review.narrative.proposedCalorieChange
      );
      setReview((current) => current && current.metrics.weekStartDate === review.metrics.weekStartDate
        ? { ...current, approvedAt: result.approvedAt }
        : current);
      setMsgTone('success');
      setMsg(`Calorie target updated to ${result.newCalories.toLocaleString()} kcal.`);
      await api.getProfileTimeline().then(setTimeline).catch(() => {
        setError('Your targets were saved. The timeline could not refresh.');
      });
    } catch (e) {
      setMsgTone('error');
      setMsg(String(e));
    } finally {
      setApproving(false);
    }
  };

  const recentLogs = useMemo(() => {
    if (!timeline?.weightSeries?.length) return [];
    return [...timeline.weightSeries].reverse().slice(0, 5);
  }, [timeline]);

  const headerChips = useMemo(() => {
    const chips = [];
    if (timeline?.summary.weeksTracked) {
      chips.push(
        <MetaChip key="weeks">{timeline.summary.weeksTracked} weeks tracked</MetaChip>
      );
    }
    if (timeline?.summary.weightDays) {
      chips.push(
        <MetaChip key="weigh-ins">{timeline.summary.weightDays} weigh-ins</MetaChip>
      );
    }
    return chips;
  }, [timeline]);

  const metrics = review?.metrics;

  const retryLoad = () => setRetry((n) => n + 1);
  if (error && !review) return <LoadError title="Could not load Progress" message={error} onRetry={retryLoad} />;

  if (loading && !review) {
    return (
      <div className="ui-page progress-page">
        <div className="progress-page-ambient" aria-hidden />
        <PageHeader eyebrow="Progress" title="Loading…" />
        <div className="progress-hero-grid progress-hero-grid-loading" aria-hidden>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="ui-skeleton progress-stat-card" />
          ))}
        </div>
        <div className="progress-layout">
          <div className="ui-skeleton progress-skeleton-panel" />
          <div className="ui-skeleton progress-skeleton-panel" />
        </div>
        <div className="ui-skeleton progress-timeline-skeleton" aria-hidden />
      </div>
    );
  }

  return (
    <div className="ui-page progress-page">
      <div className="progress-page-ambient" aria-hidden />

      <PageHeader
        eyebrow="Progress"
        title="Weekly check-in"
        subtitle="Weight trends, nutrition adherence, and coach adjustments from your ledger."
        chips={headerChips}
        actions={
          <div className="progress-header-actions">
            <HeaderLink to="/profile">Edit profile</HeaderLink>
            <HeaderLink to="/chat">Ask coach</HeaderLink>
          </div>
        }
      />

      <ProgressSummaryHero
        currentWeightKg={currentWeightKg ?? timeline?.currentWeightKg ?? null}
        weightLoggedAt={weightLoggedAt}
        weightDeltaKg={metrics ? metricNum(metrics, 'weightDeltaKg') : null}
        proteinHitRate={metrics ? metricNum(metrics, 'proteinHitRate') : null}
        proteinHitDays={metrics ? metricNum(metrics, 'proteinHitDays') : null}
        weeklyCalorieAvg={metrics ? metricNum(metrics, 'weeklyCalorieAvg') : null}
        calorieTargetAvg={metrics ? metricNum(metrics, 'calorieTargetAvg') : null}
        toTargetKg={timeline?.summary.toTargetKg ?? null}
        progressPct={timeline?.summary.progressPct ?? null}
      />

      {error && <LoadError title="Showing your last update" message={error} onRetry={retryLoad} />}
      {msg && <Alert tone={msgTone}>{msg}</Alert>}

      <div className="progress-layout">
        <div className="progress-main-column">
          {review && (
            <ProgressWeekReview
              review={review}
              narrativeLoading={narrativeLoading}
              onLoadAi={() => void loadAiNarrative()}
            />
          )}
          {review && (
            <ProgressInsightsPanel review={review} onApprove={() => void approve()} approving={approving} />
          )}
        </div>

        <aside className="progress-side-column">
          <section className="progress-side-panel">
            <ProgressWeightCard
              weight={weight}
              onWeightChange={setWeight}
              onLog={() => void logWeight()}
              logging={loggingWeight}
              recentLogs={recentLogs}
            />
          </section>
        </aside>
      </div>

      {timeline && (
        <div className="progress-timeline-wrap">
          <ProfileTimeline data={timeline} headerAction={{ to: '/profile', label: 'Edit profile' }} />
        </div>
      )}
    </div>
  );
}
