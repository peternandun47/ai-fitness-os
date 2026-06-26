import type {
  ExerciseHistoryResponse,
  ExercisePrescription,
  ExerciseSessionRecord,
  ExerciseSetRecord,
} from '../../lib/api';
import { formatDayLabel, formatShortDate } from './utils';

const STRATEGY_LABEL: Record<ExercisePrescription['strategy'], string> = {
  add_load: 'Add load',
  add_reps: 'Add reps',
  maintain: 'Maintain',
  deload: 'Deload',
  first_session: 'Find baseline',
};

const TREND_LABEL = {
  up: 'Trending up',
  down: 'Trending down',
  flat: 'Holding steady',
  insufficient_data: 'Need more sessions',
} as const;

function formatSet(set: ExerciseSetRecord): string {
  const load = set.loadKg != null ? `${set.loadKg} kg` : 'BW';
  const reps = set.reps != null ? ` × ${set.reps}` : '';
  const rpe = set.rpe != null ? ` @ RPE ${set.rpe}` : '';
  const tags = [
    set.isWarmup ? 'warmup' : null,
    set.isFailure ? 'failure' : null,
    set.isDropSet ? 'drop' : null,
  ].filter(Boolean);
  const suffix = tags.length ? ` (${tags.join(', ')})` : '';
  return `${load}${reps}${rpe}${suffix}`;
}

function SessionCard({ session }: { session: ExerciseSessionRecord }) {
  const sets = session.workingSets.length ? session.workingSets : session.sets;

  return (
    <article className="trn-ex-session">
      <header className="trn-ex-session-head">
        <div>
          <span className="trn-ex-session-date">{formatDayLabel(session.date)}</span>
          <span className="trn-ex-session-sub">{formatShortDate(session.date)} · {session.workoutType}</span>
        </div>
        {session.topWorkingSet && (
          <span className="trn-ex-session-top">
            Top {session.topWorkingSet.loadKg} kg × {session.topWorkingSet.reps}
            {session.topWorkingSet.rpe != null && <small> @ {session.topWorkingSet.rpe}</small>}
          </span>
        )}
      </header>
      <div className="trn-set-list">
        {sets.map((s) => (
          <div
            key={s.setNumber}
            className={`trn-set-pill${s.isWarmup ? ' trn-set-warmup' : ''}${s.isFailure ? ' trn-set-failure' : ''}`}
          >
            <span className="trn-set-num">{s.setNumber}</span>
            <span className="trn-set-main">{formatSet(s)}</span>
          </div>
        ))}
      </div>
      {session.workingVolumeKg > 0 && (
        <p className="trn-ex-session-vol">Working volume {session.workingVolumeKg.toLocaleString()} kg</p>
      )}
    </article>
  );
}

export function ExerciseHistoryPanel({ data }: { data: ExerciseHistoryResponse }) {
  const { history, summary, prescription } = data;
  const lastTop = summary.lastSession?.topWorkingSet;
  const prevTop = summary.previousSession?.topWorkingSet;

  if (!history.sessions.length) {
    return (
      <div className="trn-ex-empty">
        <p>No logged sessions for <strong>{history.displayName}</strong> yet.</p>
        <p>Log sets in Coach (e.g. <code>bench 3x8 @ 60kg</code>) and they will show up here with progression and targets.</p>
      </div>
    );
  }

  return (
    <div className="trn-ex-panel">
      <div className="trn-ex-stats">
        <div className="trn-ex-stat">
          <span className="trn-ex-stat-label">Sessions</span>
          <span className="trn-ex-stat-value">{summary.sessionCount}</span>
        </div>
        {summary.bestTopSet && (
          <div className="trn-ex-stat">
            <span className="trn-ex-stat-label">Best top set</span>
            <span className="trn-ex-stat-value">
              {summary.bestTopSet.loadKg}×{summary.bestTopSet.reps}
              <small>kg</small>
            </span>
            <span className="trn-ex-stat-sub">{formatShortDate(summary.bestTopSet.date)}</span>
          </div>
        )}
        {summary.bestTopSet?.estimated1Rm != null && (
          <div className="trn-ex-stat">
            <span className="trn-ex-stat-label">Est. 1RM</span>
            <span className="trn-ex-stat-value">
              {summary.bestTopSet.estimated1Rm}
              <small>kg</small>
            </span>
          </div>
        )}
        <div className="trn-ex-stat">
          <span className="trn-ex-stat-label">Top set trend</span>
          <span className={`trn-ex-stat-value trn-ex-trend-${summary.topSetTrend}`}>
            {TREND_LABEL[summary.topSetTrend]}
          </span>
          {lastTop && prevTop && (
            <span className="trn-ex-stat-sub">
              {prevTop.loadKg}×{prevTop.reps} → {lastTop.loadKg}×{lastTop.reps}
            </span>
          )}
        </div>
        {summary.volumeTrendPct != null && (
          <div className="trn-ex-stat">
            <span className="trn-ex-stat-label">Volume vs prior</span>
            <span className={`trn-ex-stat-value${summary.volumeTrendPct >= 0 ? ' trn-ex-trend-up' : ' trn-ex-trend-down'}`}>
              {summary.volumeTrendPct > 0 ? '+' : ''}{summary.volumeTrendPct}%
            </span>
          </div>
        )}
      </div>

      <section className="trn-ex-rx ui-panel">
        <div className="ui-panel-head">
          <h3 className="ui-panel-title">Next session</h3>
          <span className="trn-ex-rx-badge">{STRATEGY_LABEL[prescription.strategy]}</span>
        </div>
        <div className="ui-panel-body">
          <p className="trn-ex-rx-target">
            {prescription.targetLoadKg != null ? (
              <>
                <strong>{prescription.targetLoadKg} kg</strong>
                {' × '}
                {prescription.targetRepsMin}–{prescription.targetRepsMax} reps
                {' · '}
                {prescription.targetSets} sets
              </>
            ) : (
              <>
                {prescription.targetRepsMin}–{prescription.targetRepsMax} reps
                {' · '}
                {prescription.targetSets} sets · find a baseline load
              </>
            )}
          </p>
          <p className="trn-ex-rx-note">{prescription.rationale}</p>
        </div>
      </section>

      <section className="trn-ex-sessions">
        <h3 className="trn-ex-sessions-title">Session history</h3>
        <div className="trn-ex-session-stack">
          {history.sessions.map((session) => (
            <SessionCard key={`${session.workoutId}-${session.date}`} session={session} />
          ))}
        </div>
      </section>
    </div>
  );
}
