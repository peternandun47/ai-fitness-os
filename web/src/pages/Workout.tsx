import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { ActivityFeed } from '../components/training/ActivityFeed';
import { LoadHero, LoadStatGrid, StatTile } from '../components/training/LoadHero';
import { LogComposer } from '../components/training/LogComposer';
import { TrainingSkeleton } from '../components/TrainingSkeleton';
import { addDays, formatDateLong, recoveryBand, todayIso } from '../components/training/utils';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

export default function WorkoutPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const date = searchParams.get('date')?.slice(0, 10) ?? todayIso();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getTrainingDay>> | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [logResult, setLogResult] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [examples, setExamples] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const isToday = date === todayIso();

  const load = useCallback(async () => {
    try {
      setData(await api.getTrainingDay(date));
      setError('');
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
    const liftIds = data.activities
      .filter((a) => (a.workout?.exercises.length ?? 0) > 0)
      .map((a) => a.id);
    setExpanded(new Set(liftIds));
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

  const log = async () => {
    if (!text.trim()) return;
    setLogging(true);
    try {
      const res = await api.logWorkout(text);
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

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <TrainingSkeleton variant="daily" />;

  const heroTone = data.summary.activityCount === 0 ? 'rest' : data.dayType === 'leg' ? 'leg' : 'active';
  const loadHeadline =
    data.summary.activityCount > 0
      ? `${data.summary.activityCount} session${data.summary.activityCount === 1 ? '' : 's'} · ${data.summary.totalVolumeKg.toLocaleString()} kg`
      : undefined;

  return (
    <div className="ui-page ui-page-utility trn-page">
      <PageHeader
        eyebrow="Training"
        title={formatDateLong(data.date)}
        chips={
          <>
            <MetaChip tone={data.dayType === 'leg' ? 'leg' : 'neutral'}>
              {data.dayType.replace(/_/g, ' ')}
            </MetaChip>
            {data.load.recovery != null && (
              <MetaChip tone={recoveryBand(data.load.recovery) as 'good' | 'moderate' | 'poor'}>
                {Math.round(data.load.recovery)}% recovery
              </MetaChip>
            )}
            {data.load.strain != null && (
              <MetaChip>Strain {data.load.strain.toFixed(1)}</MetaChip>
            )}
            {isToday && <MetaChip tone="sync">Live</MetaChip>}
          </>
        }
        actions={
          <>
            <HeaderLink to="/workout/history">History</HeaderLink>
            <HeaderLink to="/chat" primary>Log with Coach</HeaderLink>
          </>
        }
      />

      <div className="ui-coach-cta">
        <p>Describe your session in plain language — Coach logs sets, load, and fatigue.</p>
        <HeaderLink to="/chat" primary>Open Coach</HeaderLink>
      </div>

      <LoadHero
        tone={heroTone}
        date={date}
        isToday={isToday}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
        onToday={() => setDate(todayIso())}
        recovery={data.load.recovery}
        strain={data.load.strain}
        headline={loadHeadline}
        stats={
          <LoadStatGrid>
            <StatTile label="Activities" value={String(data.summary.activityCount)} />
            <StatTile
              label="Volume"
              value={data.summary.totalVolumeKg > 0 ? data.summary.totalVolumeKg.toLocaleString() : '0'}
              unit="kg"
              tone={data.summary.totalVolumeKg > 0 ? 'good' : 'neutral'}
            />
            <StatTile
              label="Cardio"
              value={String(data.summary.cardioMinutes)}
              unit="min"
              hint={data.summary.cardioDistanceKm > 0 ? `${data.summary.cardioDistanceKm} km` : undefined}
            />
            {data.load.activeCalories != null ? (
              <StatTile label="Active burn" value={String(Math.round(data.load.activeCalories))} unit="kcal" />
            ) : data.load.hrvMs != null ? (
              <StatTile label="HRV" value={String(Math.round(data.load.hrvMs))} unit="ms" />
            ) : (
              <StatTile
                label="Fatigue"
                value={data.summary.avgFatigue != null ? String(data.summary.avgFatigue) : 'n/a'}
                unit="/10"
              />
            )}
          </LoadStatGrid>
        }
      />

      <div className="trn-layout">
        <Panel
          title="Activities"
          action={data.activities.length > 0 ? '/workout/history' : undefined}
          actionLabel={data.activities.length > 0 ? 'View history' : undefined}
          accent="strain"
        >
          <ActivityFeed
            activities={data.activities}
            expanded={expanded}
            onToggle={toggleExpanded}
          />
        </Panel>

        <aside className="trn-aside">
          <Panel title="Log session" accent="recovery">
            <LogComposer
              text={text}
              onChange={setText}
              onSubmit={log}
              logging={logging}
              logResult={logResult}
              examples={examples}
              onExample={setText}
            />
            <p className="trn-composer-alt">
              Or <Link to="/chat">log via Coach</Link> for natural-language entry.
            </p>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
