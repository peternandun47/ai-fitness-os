import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { activityHasExpandableDetail } from '../components/training/activity-detail-utils';
import { ActivityFeed } from '../components/training/ActivityFeed';
import { TrainingCoachCard, trainingCoachPrefill } from '../components/training/TrainingCoachCard';
import { TrainingHeader } from '../components/training/TrainingHeader';
import { TrainingHero } from '../components/training/TrainingHero';
import { TrainingWeeklySection } from '../components/training/TrainingWeeklySection';
import { LogComposer } from '../components/training/LogComposer';
import { TrainingSkeleton } from '../components/TrainingSkeleton';
import { addDays, formatDateLong, todayIso } from '../components/training/utils';
import { Alert } from '../components/ui/Alert';
import { Panel } from '../components/ui/Panel';

export default function WorkoutPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const date = searchParams.get('date')?.slice(0, 10) ?? todayIso();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getTrainingDay>> | null>(null);
  const [dashboard, setDashboard] = useState<Awaited<ReturnType<typeof api.getTrainingDashboard>> | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [logResult, setLogResult] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [examples, setExamples] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const isToday = date === todayIso();

  const load = useCallback(async () => {
    try {
      setDashboard(null);
      const day = await api.getTrainingDay(date);
      setData(day);
      setError('');
      void api.getTrainingDashboard({ date, days: 90 }).then(setDashboard).catch(() => {});
    } catch (e) {
      setError(String(e));
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.getWorkoutRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!data) return;
    const ids = data.activities
      .filter(
        (a) => (a.workout?.exercises.length ?? 0) > 0 || activityHasExpandableDetail(a)
      )
      .map((a) => a.id);
    setExpanded(new Set(ids));
  }, [data]);

  const setDate = (next: string) => {
    setSearchParams(next === todayIso() ? {} : { date: next });
  };

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const log = async (spoken?: string) => {
    const payload = (spoken ?? text).trim();
    if (!payload) return;
    setLogging(true);
    try {
      const res = await api.logWorkout(payload);
      setLogResult(`Logged · fatigue ${res.session.fatigueScore}/10 · ${Math.round(res.session.totalVolumeKg)} kg`);
      setText('');
      await load();
      const recent = await api.getWorkoutRecentExamples();
      setExamples(recent.examples);
    } catch (e) {
      setLogResult(`Error: ${e}`);
    } finally {
      setLogging(false);
    }
  };

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return <TrainingSkeleton variant="daily" />;

  const feedTitle = isToday ? "Today's activities" : formatDateLong(data.date);
  const coachPrefill = dashboard ? trainingCoachPrefill(data, dashboard) : '';

  return (
    <div className="ui-page trn-page trn-page-ambient">
      <TrainingHeader
        day={data}
        dashboard={dashboard}
        onPrevDay={() => setDate(addDays(date, -1))}
        onNextDay={() => setDate(addDays(date, 1))}
        onToday={() => setDate(todayIso())}
      />

      <div className="trn-top-bento">
        {dashboard ? (
          <TrainingHero data={dashboard} />
        ) : (
          <div className="trn-skeleton-block trn-hero" aria-hidden />
        )}
        <Panel
          title="Coach"
          accent="coach"
          className="trn-bento-coach"
          action="/chat"
          actionLabel="Ask coach →"
          actionState={coachPrefill ? { prefill: coachPrefill } : undefined}
        >
          {dashboard ? (
            <TrainingCoachCard day={data} dashboard={dashboard} />
          ) : (
            <div className="trn-skeleton-block" style={{ minHeight: '5rem' }} aria-hidden />
          )}
        </Panel>
      </div>

      <div className="trn-bento">
        {dashboard ? (
          <TrainingWeeklySection data={dashboard} />
        ) : (
          <div className="trn-skeleton-block" style={{ minHeight: '12rem' }} aria-hidden />
        )}
      </div>

      <details className="trn-feed-panel trn-bento-feed" open={data.activities.length > 0}>
        <summary className="trn-feed-panel-summary">
          <span className="trn-feed-panel-summary-main">
            <span className="trn-feed-chevron" aria-hidden />
            <span className="trn-feed-panel-title">{feedTitle}</span>
          </span>
          <span className="trn-feed-panel-meta">
            {data.activities.length > 0
              ? `${data.activities.length} activit${data.activities.length === 1 ? 'y' : 'ies'}`
              : data.summary.runWalkSessions > 0
                ? `${data.summary.runWalkSessions} on Running`
                : 'No sessions'}
          </span>
        </summary>
        <div className="trn-feed-panel-body">
          <ActivityFeed
            activities={data.activities}
            expanded={expanded}
            onToggle={toggleExpanded}
            runWalkSessions={data.summary.runWalkSessions}
          />
        </div>
      </details>

      <details className="trn-feed-panel trn-log-panel">
        <summary className="trn-feed-panel-summary">
          <span className="trn-feed-panel-summary-main">
            <span className="trn-feed-chevron" aria-hidden />
            <span className="trn-feed-panel-title">Log session</span>
          </span>
          <span className="trn-feed-panel-meta">Coach parser</span>
        </summary>
        <div className="trn-feed-panel-body">
          <p className="trn-log-lead">Describe sets in plain language — volume and fatigue parse automatically.</p>
          <LogComposer
            text={text}
            onChange={setText}
            onSubmit={log}
            logging={logging}
            logResult={logResult}
            examples={examples}
            onExample={setText}
          />
        </div>
      </details>
    </div>
  );
}
