import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ExerciseHistoryResponse, type RecentLoggedExercise } from '../../lib/api';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import {
  LIFT_HORIZON_OPTIONS,
  buildLiftSessionPoints,
  chartMetricLabel,
  formatLiftTopSet,
  type LiftHorizonWeeks,
} from './lift-progress';
import type { ExerciseProgressRow } from './muscle-progress';
import { formatShortDate } from './utils';

interface SelectedLift {
  key: string;
  name: string;
  canonicalId: string | null;
  query: string;
}

function rowToSelected(row: ExerciseProgressRow): SelectedLift {
  return {
    key: row.key,
    name: row.name,
    canonicalId: row.canonicalId,
    query: row.canonicalId || row.name,
  };
}

const TREND_LABEL = {
  up: 'Trending up',
  down: 'Trending down',
  flat: 'Holding steady',
  insufficient_data: 'Need more sessions',
} as const;

function LiftSessionChart({ points }: { points: ReturnType<typeof buildLiftSessionPoints> }) {
  const active = points.filter((p) => p.chartValue > 0);
  if (active.length === 0) return null;

  const maxVal = Math.max(...active.map((p) => p.chartValue), 1);
  const unit = active[active.length - 1]?.chartUnit ?? 'kg';
  const metricLabel = chartMetricLabel(unit);

  return (
    <div className="trn-lift-chart">
      <p className="trn-lift-chart-label">{metricLabel} per session</p>
      <div
        className="trn-lift-bars trn-lift-bars-compact"
        role="img"
        aria-label={`${metricLabel} over ${active.length} sessions`}
      >
        {active.map((p) => {
          const pct = Math.round((p.chartValue / maxVal) * 100);
          const topLabel = formatLiftTopSet(p.topLoadKg, p.topReps);
          return (
            <div
              key={p.date}
              className="trn-lift-col trn-lift-col-active"
              title={`${formatShortDate(p.date)}: ${topLabel}`}
            >
              <span className="trn-lift-value">
                {unit === 'kg' && <small>~</small>}
                {Math.round(p.chartValue * 10) / 10}
                {unit === 'kg' && <small>kg</small>}
                {unit === 'reps' && <small>r</small>}
              </span>
              <div className="trn-lift-track">
                <div className="trn-lift-fill" style={{ height: `${Math.max(pct, 12)}%` }} />
              </div>
              <span className="trn-lift-date">{stripYearFromChartLabel(formatShortDate(p.date))}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ExerciseLiftProgress({
  exerciseRows,
  selectedKey,
  onSelectKey,
}: {
  exerciseRows: ExerciseProgressRow[];
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
}) {
  const [horizon, setHorizon] = useState<LiftHorizonWeeks>(12);
  const [recent, setRecent] = useState<RecentLoggedExercise[]>([]);
  const [data, setData] = useState<ExerciseHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedLift, setSelectedLift] = useState<SelectedLift | null>(null);
  const [expanded, setExpanded] = useState(false);

  const pickerOptions = exerciseRows.length > 0 ? exerciseRows : [];
  const hasPickers = pickerOptions.length > 0 || recent.length > 0;

  const loadHistory = useCallback(async (query: string, weeks: LiftHorizonWeeks) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getExerciseHistory({
        q: query,
        weeks,
        limit: Math.min(weeks * 3, 36),
      });
      setData(res);
    } catch (e) {
      setError(String(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.getRecentLoggedExercises(10).then((r) => setRecent(r.exercises)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedLift) {
      setData(null);
      return;
    }
    void loadHistory(selectedLift.query, horizon);
  }, [selectedLift, horizon, loadHistory]);

  useEffect(() => {
    if (!selectedKey) return;
    const row = exerciseRows.find((r) => r.key === selectedKey);
    if (row) {
      setSelectedLift(rowToSelected(row));
      setExpanded(true);
    }
  }, [selectedKey, exerciseRows]);

  const pickRow = (row: ExerciseProgressRow) => {
    setSelectedLift(rowToSelected(row));
    onSelectKey(row.key);
    setExpanded(true);
  };

  const pickRecent = (ex: RecentLoggedExercise) => {
    const key = ex.canonicalId ?? ex.query.toLowerCase();
    setSelectedLift({
      key,
      name: ex.displayName,
      canonicalId: ex.canonicalId,
      query: ex.query,
    });
    onSelectKey(key);
    setExpanded(true);
  };

  if (!hasPickers) return null;

  const points = data ? buildLiftSessionPoints(data.history.sessions) : [];
  const historyQuery = selectedLift ? encodeURIComponent(selectedLift.query) : '';
  const recentNotInList = recent.filter(
    (r) => !pickerOptions.some((p) => p.key === (r.canonicalId ?? r.query.toLowerCase()))
  );

  return (
    <section className={`trn-lift-progress-section${expanded ? ' trn-lift-progress-expanded' : ''}`}>
      <button
        type="button"
        className="trn-lift-progress-toggle"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className={`trn-lift-progress-chevron${expanded ? ' trn-lift-progress-chevron-open' : ''}`} aria-hidden />
        <span className="trn-lift-progress-toggle-label">Track a lift</span>
        {selectedLift && !expanded && (
          <span className="trn-lift-progress-toggle-sub">{selectedLift.name}</span>
        )}
      </button>

      {expanded && (
        <div className="trn-lift-progress-body">
          <div className="trn-lift-progress-toolbar">
            <div className="trn-lift-horizon" role="group" aria-label="Time horizon">
              {LIFT_HORIZON_OPTIONS.map((opt) => (
                <button
                  key={opt.weeks}
                  type="button"
                  className={`trn-lift-horizon-btn${horizon === opt.weeks ? ' trn-lift-horizon-btn-active' : ''}`}
                  onClick={() => setHorizon(opt.weeks)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="trn-lift-picker">
            {pickerOptions.map((row) => (
              <button
                key={row.key}
                type="button"
                className={`trn-lift-chip${selectedLift?.key === row.key ? ' trn-lift-chip-active' : ''}`}
                onClick={() => pickRow(row)}
              >
                {row.name}
              </button>
            ))}
            {recentNotInList.slice(0, 4).map((ex) => {
              const key = ex.canonicalId ?? ex.query.toLowerCase();
              return (
                <button
                  key={`recent-${ex.query}`}
                  type="button"
                  className={`trn-lift-chip trn-lift-chip-recent${selectedLift?.key === key ? ' trn-lift-chip-active' : ''}`}
                  onClick={() => pickRecent(ex)}
                >
                  {ex.displayName}
                </button>
              );
            })}
          </div>

          {loading && <p className="trn-lift-loading">Loading {selectedLift?.name ?? 'lift'}…</p>}
          {error && <p className="trn-lift-error">{error}</p>}

          {!loading && selectedLift && data && data.history.sessions.length === 0 && (
            <p className="trn-muscle-section-hint">
              No sessions for <strong>{selectedLift.name}</strong> in the last {horizon} weeks.
            </p>
          )}

          {!loading && data && data.history.sessions.length > 0 && (
            <div className="trn-lift-panel">
              <div className="trn-lift-summary trn-lift-summary-compact">
                <span className="trn-lift-stat-inline">
                  {data.summary.sessionCount} sessions
                </span>
                {data.summary.bestTopSet && (
                  <span className="trn-lift-stat-inline">
                    Best {data.summary.bestTopSet.loadKg}×{data.summary.bestTopSet.reps}
                  </span>
                )}
                <span className={`trn-lift-stat-inline trn-lift-trend-${data.summary.topSetTrend}`}>
                  {TREND_LABEL[data.summary.topSetTrend]}
                </span>
                <Link to={`/workout/exercise?q=${historyQuery}`} className="trn-muscle-exercise-link trn-lift-footer-inline">
                  Full history →
                </Link>
              </div>
              <LiftSessionChart points={points} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
