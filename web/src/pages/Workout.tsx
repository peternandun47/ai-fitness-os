import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ActivityFeed } from '../components/training/ActivityFeed';
import { TrainingCoachCard, trainingCoachPrefill } from '../components/training/TrainingCoachCard';
import { TrainingHeader } from '../components/training/TrainingHeader';
import { TrainingHero } from '../components/training/TrainingHero';
import { TrainingWeeklySection } from '../components/training/TrainingWeeklySection';
import { LogComposer } from '../components/training/LogComposer';
import { TrainingSkeleton } from '../components/TrainingSkeleton';
import { addDays, formatDateLong, todayIso } from '../components/training/utils';
import { LoadError } from '../components/ui/LoadError';
import { Panel } from '../components/ui/Panel';
import { useFocusOnHash } from '../hooks/useFocusOnHash';

export default function WorkoutPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const date = searchParams.get('date')?.slice(0, 10) || undefined;
  return <TrainingDay key={date ?? 'today'} date={date} onDateChange={(next) => setSearchParams(next ? { date: next } : {})} />;
}

function TrainingDay({ date, onDateChange }: { date?: string; onDateChange: (date?: string) => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getTrainingDay>> | null>(null);
  const [dashboard, setDashboard] = useState<Awaited<ReturnType<typeof api.getTrainingDashboard>> | null>(null);
  const [error, setError] = useState('');
  const [dashboardError, setDashboardError] = useState('');
  const [text, setText] = useState('');
  const [logResult, setLogResult] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const logInFlight = useRef(false);
  const [examples, setExamples] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const todayDate = data?.todayDate ?? (!date ? data?.date : undefined) ?? todayIso();
  const isToday = !date || data?.date === todayDate;
  useFocusOnHash('log-workout', isToday && Boolean(data));

  const loadDashboard = useCallback(async (day: string) => {
    setDashboardError('');
    try {
      setDashboard(await api.getTrainingDashboard({ date: day, days: 90 }));
    } catch (e) {
      setDashboardError(e instanceof Error ? e.message : 'Could not load weekly training.');
    }
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const day = await api.getTrainingDay(date);
      setData(day);
      void loadDashboard(day.date);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this training day.');
    }
  }, [date, loadDashboard]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isToday) return;
    api.getWorkoutRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});
  }, [isToday]);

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
    if (!payload || !isToday || logInFlight.current) return;
    logInFlight.current = true;
    setLogResult(null);
    setLogging(true);
    try {
      const res = await api.logWorkout(payload);
      if (res.logged === false) {
        setText(payload);
        setLogResult(res.needsClarification?.join(' ') || 'Add more detail about your exercises and sets.');
        return;
      }
      setLogResult(`Logged · fatigue ${res.session.fatigueScore}/10 · ${Math.round(res.session.totalVolumeKg)} kg`);
      setText('');
      await load();
      void api.getWorkoutRecentExamples().then((recent) => setExamples(recent.examples)).catch(() => {});
    } catch (e) {
      setLogResult(`Error: ${e}`);
    } finally {
      setLogging(false);
      logInFlight.current = false;
    }
  };

  if (error && !data) return <LoadError title="Could not load Training" message={error} onRetry={load} />;
  if (!data) return <TrainingSkeleton variant="daily" />;

  const feedTitle = isToday ? "Today's activities" : formatDateLong(data.date);
  const coachPrefill = dashboard ? trainingCoachPrefill(data, dashboard) : '';

  return (
    <div className="ui-page trn-page trn-page-ambient">
      <TrainingHeader
        day={data}
        dashboard={dashboard}
        isToday={isToday}
        todayDate={todayDate}
        onPrevDay={() => onDateChange(addDays(data.date, -1))}
        onNextDay={() => {
          const next = addDays(data.date, 1);
          onDateChange(next >= todayDate ? undefined : next);
        }}
        onToday={() => onDateChange()}
      />
      {error && <LoadError title="Showing your last update" message={error} onRetry={load} />}

      {isToday && (
        <details className="trn-feed-panel trn-log-panel log-anchor" id="log-workout" tabIndex={-1}>
          <summary className="trn-feed-panel-summary">
            <span className="trn-feed-panel-summary-main">
              <span className="trn-feed-chevron" aria-hidden />
              <span className="trn-feed-panel-title">Log a workout</span>
            </span>
          </summary>
          <div className="trn-feed-panel-body">
            <p className="trn-log-lead">Describe your workout, including sets, reps and weight.</p>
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
      )}
      {!isToday && <Link className="ui-btn training-log-today" to="/workout#log-workout">Log today’s workout</Link>}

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

      {dashboardError ? (
        <LoadError title="Could not load weekly training" message={dashboardError} onRetry={() => loadDashboard(data.date)} />
      ) : dashboard ? (
        <>
          <div className="trn-top-bento">
            <TrainingHero data={dashboard} />
            <Panel title="Coach" accent="coach" className="trn-bento-coach"
              action="/chat" actionLabel="Ask Coach" actionState={{ prefill: coachPrefill }}
            >
              <TrainingCoachCard day={data} dashboard={dashboard} />
            </Panel>
          </div>
          <div className="trn-bento"><TrainingWeeklySection data={dashboard} /></div>
        </>
      ) : (
        <div className="trn-skeleton-block" style={{ minHeight: '12rem' }} role="status">
          <span className="sr-only">Loading weekly training</span>
        </div>
      )}
    </div>
  );
}
