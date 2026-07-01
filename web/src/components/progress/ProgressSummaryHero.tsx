import { formatKcal, formatPercent, formatShortDate, formatSignedKg } from './progress-utils';

export function ProgressSummaryHero({
  currentWeightKg,
  weightLoggedAt,
  weightDeltaKg,
  proteinHitRate,
  proteinHitDays,
  weeklyCalorieAvg,
  calorieTargetAvg,
  toTargetKg,
  progressPct,
}: {
  currentWeightKg: number | null;
  weightLoggedAt: string | null;
  weightDeltaKg: number | null;
  proteinHitRate: number | null;
  proteinHitDays: number | null;
  weeklyCalorieAvg: number | null;
  calorieTargetAvg: number | null;
  toTargetKg: number | null;
  progressPct: number | null;
}) {
  const loggedLabel = formatShortDate(weightLoggedAt);
  const calorieGap =
    weeklyCalorieAvg != null && calorieTargetAvg != null && calorieTargetAvg > 0
      ? Math.round(weeklyCalorieAvg - calorieTargetAvg)
      : null;

  return (
    <div className="progress-hero-grid">
      <article className="progress-stat-card progress-stat-weight">
        <span className="progress-stat-label">Current weight</span>
        <p className="progress-stat-value">
          {currentWeightKg != null ? (
            <>
              {currentWeightKg}
              <span className="progress-stat-unit">kg</span>
            </>
          ) : (
            <span className="progress-stat-empty">Not logged</span>
          )}
        </p>
        <span className="progress-stat-meta">
          {loggedLabel ? `Last weigh-in ${loggedLabel}` : 'Log a weigh-in below'}
        </span>
      </article>

      <article className="progress-stat-card progress-stat-delta">
        <span className="progress-stat-label">This week</span>
        <p
          className={`progress-stat-value${
            weightDeltaKg != null && weightDeltaKg < -0.05
              ? ' progress-stat-value-positive'
              : weightDeltaKg != null && weightDeltaKg > 0.05
                ? ' progress-stat-value-warning'
                : ''
          }`}
        >
          {formatSignedKg(weightDeltaKg)}
        </p>
        <span className="progress-stat-meta">7-day trend</span>
      </article>

      <article className="progress-stat-card progress-stat-protein">
        <span className="progress-stat-label">Protein</span>
        <p className="progress-stat-value">
          {proteinHitRate != null ? (
            <>
              {formatPercent(proteinHitRate)}
            </>
          ) : (
            <span className="progress-stat-empty">No data</span>
          )}
        </p>
        <span className="progress-stat-meta">
          {proteinHitDays != null ? `${proteinHitDays} days on target` : 'Hit rate this week'}
        </span>
      </article>

      <article className="progress-stat-card progress-stat-calories">
        <span className="progress-stat-label">Calories</span>
        <p className="progress-stat-value">
          {weeklyCalorieAvg != null ? (
            <>
              {formatKcal(weeklyCalorieAvg)}
              <span className="progress-stat-unit">kcal</span>
            </>
          ) : (
            <span className="progress-stat-empty">No logs</span>
          )}
        </p>
        <span className="progress-stat-meta">
          {calorieGap != null
            ? `${calorieGap >= 0 ? '+' : ''}${calorieGap} vs target avg`
            : calorieTargetAvg
              ? `Target ~${formatKcal(calorieTargetAvg)}`
              : 'Weekly average'}
        </span>
      </article>

      <article className="progress-stat-card progress-stat-goal">
        <span className="progress-stat-label">Goal progress</span>
        <p className="progress-stat-value">
          {progressPct != null ? (
            <>
              {Math.round(progressPct)}
              <span className="progress-stat-unit">%</span>
            </>
          ) : (
            <span className="progress-stat-empty">Set target</span>
          )}
        </p>
        <span className="progress-stat-meta">
          {toTargetKg != null ? `${Math.abs(toTargetKg)} kg to target` : 'Add target on Profile'}
        </span>
      </article>
    </div>
  );
}
