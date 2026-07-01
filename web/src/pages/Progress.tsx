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
  const [weight, setWeight] = useState('');
  const [msg, setMsg] = useState('');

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
  }, [loadContext]);

  const loadAiNarrative = async () => {
    setNarrativeLoading(true);
    try {
      setReview(await loadReview({ narratives: true }));
    } catch {
      // Keep rules-based review.
    } finally {
      setNarrativeLoading(false);
    }
  };

  const logWeight = async () => {
    const w = parseFloat(weight);
    if (!Number.isFinite(w) || w <= 0) {
      setMsg('Enter a valid weight in kg.');
      return;
    }
    setLoggingWeight(true);
    setMsg('');
    try {
      await api.logBodyweight(w);
      setWeight('');
      const [timelineData, profileData, reviewData] = await Promise.all([
        api.getProfileTimeline(),
        api.getProfile(),
        loadReview(),
      ]);
      setTimeline(timelineData);
      setReview(reviewData);
      if (profileData.snapshot) {
        setCurrentWeightKg(profileData.snapshot.body.weightKg);
        setWeightLoggedAt(profileData.snapshot.body.weightLoggedAt);
      }
      setMsg('Weight logged.');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setLoggingWeight(false);
    }
  };

  const approve = async () => {
    if (!review) return;
    setApproving(true);
    setMsg('');
    try {
      await api.approveWeeklyReview(
        review.metrics.weekStartDate as string,
        review.narrative.proposedCalorieChange
      );
      setTimeline(await api.getProfileTimeline());
      setMsg('Targets updated for next week.');
    } catch (e) {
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

  if (error && !review) return <Alert tone="error">{error}</Alert>;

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

      {msg && (
        <Alert tone={msg.includes('logged') || msg.includes('updated') ? 'success' : 'error'}>
          {msg}
        </Alert>
      )}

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
