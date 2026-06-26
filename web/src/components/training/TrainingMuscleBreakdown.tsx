import { type CSSProperties, type KeyboardEvent, type ReactNode, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TrainingWeekBucket } from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { ExerciseLiftProgress } from './ExerciseLiftProgress';
import { formatShortDate } from './utils';
import {
  MUSCLE_BUCKET_LABELS,
  MUSCLE_BUCKET_ORDER,
  MUSCLE_COLORS,
  activeMuscleBuckets,
  buildExerciseProgressRows,
  canCompareWeekOverWeek,
  exercisesForMuscleBucket,
  formatTopSet,
  formatWeekLiftCell,
  muscleGroupHasData,
  muscleSetsForWeek,
  pickDisplayWeeks,
  progressionInsight,
  setsDelta,
  weeksWithLiftData,
  type ExerciseProgressRow,
} from './muscle-progress';

function weekLabel(weekStart: string): string {
  return stripYearFromChartLabel(formatShortDate(weekStart));
}

function heaviestTopInGroup(exercises: ExerciseProgressRow[], weekStart: string): string | null {
  let best: { loadKg: number; reps: number } | null = null;
  for (const ex of exercises) {
    const stats = ex.byWeek.get(weekStart);
    if (!stats) continue;
    const load = stats.topLoadKg ?? 0;
    const reps = stats.topReps ?? 0;
    if (load <= 0 && reps <= 0) continue;
    if (
      !best ||
      load > best.loadKg ||
      (load === best.loadKg && reps > best.reps) ||
      (best.loadKg <= 0 && reps > best.reps)
    ) {
      best = { loadKg: load, reps };
    }
  }
  if (!best) return null;
  return formatTopSet(best.loadKg > 0 ? best.loadKg : null, best.reps);
}

function DeltaCell({ delta, show }: { delta: number | null; show: boolean }) {
  if (!show || delta == null || delta === 0) {
    return <span className="trn-muscle-compare-delta">—</span>;
  }
  const cls = delta > 0 ? ' trn-muscle-compare-delta-up' : ' trn-muscle-compare-delta-down';
  return (
    <span className={`trn-muscle-compare-delta${cls}`}>
      {delta > 0 ? '+' : ''}
      {delta}
    </span>
  );
}

function ProgressionGrid({
  weekCols,
  nameHeader,
  children,
  lastColHeader,
  showDelta,
}: {
  weekCols: TrainingWeekBucket[];
  nameHeader: string;
  children: ReactNode;
  lastColHeader?: string;
  showDelta: boolean;
}) {
  const colCount = weekCols.length;
  const gridStyle = {
    gridTemplateColumns: `minmax(6.5rem, 1.25fr) repeat(${colCount}, minmax(4rem, 1fr))${showDelta ? ' minmax(3rem, 0.85fr)' : ''} minmax(4.5rem, 1fr)`,
  } as const;

  return (
    <div className="trn-muscle-progress-wrap">
      <div className="trn-muscle-progress-head" style={gridStyle}>
        <span className="trn-muscle-progress-name-col">{nameHeader}</span>
        {weekCols.map((w) => (
          <span key={w.weekStart} className="trn-muscle-progress-week-col" title={w.weekStart}>
            {weekLabel(w.weekStart)}
          </span>
        ))}
        {showDelta && <span className="trn-muscle-progress-week-col">Δ</span>}
        <span className="trn-muscle-progress-week-col">{lastColHeader ?? 'Top'}</span>
      </div>
      <div className="trn-muscle-progress-body">{children}</div>
    </div>
  );
}

function ExerciseProgressRows({
  weekCols,
  rows,
  showDelta,
  selectedKey,
  onSelectKey,
}: {
  weekCols: TrainingWeekBucket[];
  rows: ExerciseProgressRow[];
  showDelta: boolean;
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
}) {
  const gridStyle = {
    gridTemplateColumns: `minmax(6.5rem, 1.25fr) repeat(${weekCols.length}, minmax(4rem, 1fr))${showDelta ? ' minmax(3rem, 0.85fr)' : ''} minmax(4.5rem, 1fr)`,
  } as const;

  if (rows.length === 0) {
    return <p className="trn-muscle-group-empty">No exercises logged in this group yet.</p>;
  }

  return (
    <>
      {rows.map((row) => {
        const weekSets = weekCols.map((w) => row.byWeek.get(w.weekStart)?.sets ?? 0);
        const delta = setsDelta(weekSets);
        const latestWeek = weekCols[weekCols.length - 1];
        const latest = latestWeek ? row.byWeek.get(latestWeek.weekStart) : null;

        return (
          <div
            key={row.key}
            className={`trn-muscle-progress-row trn-muscle-progress-row-active${selectedKey === row.key ? ' trn-muscle-progress-row-selected' : ''}`}
            style={gridStyle}
          >
            <span className="trn-muscle-compare-name">
              <button
                type="button"
                className="trn-muscle-exercise-select"
                onClick={() => onSelectKey(row.key)}
                title={`Track ${row.name} over time`}
              >
                {row.name}
              </button>
              <Link
                to={`/workout/exercise?q=${encodeURIComponent(row.canonicalId || row.name)}`}
                className="trn-muscle-exercise-link trn-muscle-exercise-link-detail"
                title="Full session history"
              >
                ↗
              </Link>
            </span>
            {weekCols.map((w) => {
              const cell = formatWeekLiftCell(row.byWeek.get(w.weekStart));
              return (
                <span key={w.weekStart} className="trn-muscle-progress-cell">
                  <strong>{cell.setsLine}</strong>
                  {cell.weightLine && <small className="trn-muscle-progress-weight">{cell.weightLine}</small>}
                  {cell.volumeLine && <small className="trn-muscle-progress-vol">{cell.volumeLine}</small>}
                </span>
              );
            })}
            <DeltaCell delta={delta} show={showDelta} />
            <span className="trn-muscle-progress-cell trn-muscle-progress-top">
              {formatTopSet(latest?.topLoadKg ?? null, latest?.topReps ?? null)}
            </span>
          </div>
        );
      })}
    </>
  );
}

function MuscleGroupSection({
  bucket,
  weekCols,
  exercises,
  showDelta,
  isOpen,
  onToggle,
  selectedKey,
  onSelectKey,
  hasData,
}: {
  bucket: string;
  weekCols: TrainingWeekBucket[];
  exercises: ExerciseProgressRow[];
  showDelta: boolean;
  isOpen: boolean;
  onToggle: () => void;
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  hasData: boolean;
}) {
  const label = MUSCLE_BUCKET_LABELS[bucket] ?? bucket;
  const weekSets = weekCols.map((w) => muscleSetsForWeek(w, bucket)?.sets ?? 0);
  const weekVol = weekCols.map((w) => muscleSetsForWeek(w, bucket)?.volumeKg ?? 0);
  const delta = setsDelta(weekSets);
  const latestSets = weekSets[weekSets.length - 1] ?? 0;
  const latestVol = weekVol[weekVol.length - 1] ?? 0;
  const totalSets = weekSets.reduce((s, n) => s + n, 0);
  const latestWeekStart = weekCols[weekCols.length - 1]?.weekStart;
  const groupTopWeight = latestWeekStart
    ? heaviestTopInGroup(exercises, latestWeekStart)
    : null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };

  return (
    <section
      className={`trn-muscle-group-section${isOpen ? ' trn-muscle-group-open' : ''}${hasData ? '' : ' trn-muscle-group-idle'}`}
      style={{ '--muscle-accent': MUSCLE_COLORS[bucket] } as CSSProperties}
    >
      <button
        type="button"
        className="trn-muscle-group-trigger"
        onClick={onToggle}
        onKeyDown={onKeyDown}
        aria-expanded={isOpen}
      >
        <span className={`trn-muscle-group-chevron${isOpen ? ' trn-muscle-group-chevron-open' : ''}`} aria-hidden />
        <span className="trn-muscle-compare-dot" style={{ background: MUSCLE_COLORS[bucket] }} aria-hidden />
        <span className="trn-muscle-group-title">{label}</span>
        <span className="trn-muscle-group-meta">
          {latestSets > 0 ? (
            <>
              <strong>{latestSets}</strong> sets
              {groupTopWeight && (
                <span className="trn-muscle-group-meta-sub"> · top {groupTopWeight}</span>
              )}
              {latestVol > 0 && (
                <span className="trn-muscle-group-meta-sub"> · {latestVol.toLocaleString()} kg vol</span>
              )}
            </>
          ) : totalSets > 0 ? (
            <>{totalSets} sets total</>
          ) : (
            <span className="trn-muscle-group-meta-empty">No sets logged</span>
          )}
        </span>
        {showDelta && (
          <span className="trn-muscle-group-delta">
            <DeltaCell delta={delta} show />
          </span>
        )}
      </button>

      {isOpen && (
        <div className="trn-muscle-group-body">
          {weekCols.length > 0 ? (
            <ProgressionGrid weekCols={weekCols} nameHeader="Exercise" lastColHeader="Top set" showDelta={showDelta}>
              <ExerciseProgressRows
                weekCols={weekCols}
                rows={exercises}
                showDelta={showDelta}
                selectedKey={selectedKey}
                onSelectKey={onSelectKey}
              />
            </ProgressionGrid>
          ) : (
            <p className="trn-muscle-group-empty">Log lifts in Coach to see weekly progression here.</p>
          )}
        </div>
      )}
    </section>
  );
}

export function TrainingMuscleBreakdown({ weeks }: { weeks: TrainingWeekBucket[] }) {
  const [selectedLiftKey, setSelectedLiftKey] = useState<string | null>(null);
  const onSelectLift = useCallback((key: string) => setSelectedLiftKey(key), []);

  const activeWeeks = weeksWithLiftData(weeks);
  const displayWeeks = pickDisplayWeeks(weeks);
  const compareWeeks = canCompareWeekOverWeek(weeks);
  const showDelta = compareWeeks && displayWeeks.length >= 2;
  const insight = progressionInsight(activeWeeks.length);
  const currentWeek = activeWeeks[activeWeeks.length - 1];
  const currentBuckets = currentWeek?.muscleBuckets ?? [];
  const activeMuscles = currentBuckets.filter((m) => m.sets > 0);
  const totalSets = activeMuscles.reduce((s, m) => s + m.sets, 0);
  const exerciseRows = buildExerciseProgressRows(weeks);
  const bucketsWithData = useMemo(
    () => activeMuscleBuckets(weeks, exerciseRows),
    [weeks, exerciseRows]
  );

  const defaultOpen = useMemo(() => new Set(bucketsWithData), [bucketsWithData]);
  const [openBuckets, setOpenBuckets] = useState<Set<string> | null>(null);
  const effectiveOpen = openBuckets ?? defaultOpen;

  const toggleBucket = useCallback(
    (bucket: string) => {
      setOpenBuckets((prev) => {
        const base = prev ?? new Set(defaultOpen);
        const next = new Set(base);
        if (next.has(bucket)) next.delete(bucket);
        else next.add(bucket);
        return next;
      });
    },
    [defaultOpen]
  );

  if (totalSets === 0 && exerciseRows.length === 0) {
    return (
      <div className="trn-muscle-panel trn-muscle-panel-compact">
        <MuscleGroupsPanel
          weekCols={displayWeeks}
          exerciseRows={exerciseRows}
          weeks={weeks}
          showDelta={showDelta}
          effectiveOpen={effectiveOpen}
          toggleBucket={toggleBucket}
          selectedLiftKey={selectedLiftKey}
          onSelectLift={onSelectLift}
          insight={null}
          weekStrip={null}
        />
        <p className="trn-muscle-empty trn-muscle-empty-inline">
          Log sets in Coach to fill in progression.
        </p>
        <ExerciseLiftProgress
          exerciseRows={exerciseRows}
          selectedKey={selectedLiftKey}
          onSelectKey={onSelectLift}
        />
      </div>
    );
  }

  const weekStrip =
    totalSets > 0 ? (
      <div className="trn-muscle-week-strip" role="img" aria-label={`${totalSets} sets this week`}>
        <div className="trn-muscle-stack-bar trn-muscle-stack-bar-compact">
          {activeMuscles.map((m) => (
            <span
              key={m.bucket}
              className="trn-muscle-stack-seg"
              style={{
                flexGrow: m.sets,
                flexBasis: 0,
                background: MUSCLE_COLORS[m.bucket] ?? 'var(--trn-accent)',
              }}
              title={`${m.label} ${m.sets} sets`}
            />
          ))}
        </div>
        <span className="trn-muscle-week-strip-label">{totalSets} sets</span>
      </div>
    ) : null;

  return (
    <div className="trn-muscle-panel trn-muscle-panel-compact">
      <MuscleGroupsPanel
        weekCols={displayWeeks}
        exerciseRows={exerciseRows}
        weeks={weeks}
        showDelta={showDelta}
        effectiveOpen={effectiveOpen}
        toggleBucket={toggleBucket}
        selectedLiftKey={selectedLiftKey}
        onSelectLift={onSelectLift}
        insight={insight}
        weekStrip={weekStrip}
      />

      <ExerciseLiftProgress
        exerciseRows={exerciseRows}
        selectedKey={selectedLiftKey}
        onSelectKey={onSelectLift}
      />
    </div>
  );
}

function MuscleGroupsPanel({
  weekCols,
  exerciseRows,
  weeks,
  showDelta,
  effectiveOpen,
  toggleBucket,
  selectedLiftKey,
  onSelectLift,
  insight,
  weekStrip,
}: {
  weekCols: TrainingWeekBucket[];
  exerciseRows: ExerciseProgressRow[];
  weeks: TrainingWeekBucket[];
  showDelta: boolean;
  effectiveOpen: Set<string>;
  toggleBucket: (bucket: string) => void;
  selectedLiftKey: string | null;
  onSelectLift: (key: string) => void;
  insight: string | null;
  weekStrip: ReactNode;
}) {
  return (
    <section className="trn-muscle-groups-panel">
      {(weekStrip || insight) && (
        <div className="trn-muscle-groups-toolbar">
          {weekStrip}
          {insight && <p className="trn-muscle-insight trn-muscle-insight-inline">{insight}</p>}
        </div>
      )}
      <div className="trn-muscle-group-stack">
        {MUSCLE_BUCKET_ORDER.map((bucket) => (
          <MuscleGroupSection
            key={bucket}
            bucket={bucket}
            weekCols={weekCols}
            exercises={exercisesForMuscleBucket(exerciseRows, bucket)}
            showDelta={showDelta}
            isOpen={effectiveOpen.has(bucket)}
            onToggle={() => toggleBucket(bucket)}
            selectedKey={selectedLiftKey}
            onSelectKey={onSelectLift}
            hasData={muscleGroupHasData(bucket, weeks, exerciseRows)}
          />
        ))}
      </div>
    </section>
  );
}
