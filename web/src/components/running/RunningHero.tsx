import type { RunningDashboardResponse } from '../../lib/api';
import { formatPace } from '../training/utils';

type RangeDays = 30 | 90 | 180;

export function RunningHero({
  week,
  period,
  rangeDays,
  onRangeChange,
}: {
  week: RunningDashboardResponse['thisWeek'];
  period: RunningDashboardResponse['period'];
  rangeDays: RangeDays;
  onRangeChange: (days: RangeDays) => void;
}) {
  const movingLabel =
    week.movingMin >= 60
      ? `${Math.floor(week.movingMin / 60)}h ${week.movingMin % 60}m`
      : `${week.movingMin} min`;

  return (
    <section className="run-hero" aria-label="Running summary">
      <div className="run-hero-ambient" aria-hidden />
      <div className="run-hero-glow" aria-hidden />

      <div className="run-hero-inner">
        <div className="run-hero-top">
          <div className="run-hero-copy">
            <p className="run-hero-eyebrow">This week</p>
            <h2 className="run-hero-distance">
              {week.distanceKm > 0 ? (
                <>
                  {week.distanceKm}
                  <span className="run-hero-unit">km</span>
                </>
              ) : (
                <span className="run-hero-empty">No runs yet</span>
              )}
            </h2>
            <p className="run-hero-meta">
              {week.runs > 0 ? (
                <>
                  <span>{week.runs} run{week.runs === 1 ? '' : 's'}</span>
                  <span className="run-hero-dot" aria-hidden />
                  <span>{movingLabel} moving</span>
                  {week.elevationM > 0 && (
                    <>
                      <span className="run-hero-dot" aria-hidden />
                      <span>{week.elevationM} m gain</span>
                    </>
                  )}
                </>
              ) : (
                'Lace up — your week starts here'
              )}
            </p>
          </div>

          <div className="run-hero-range" role="group" aria-label="Date range">
            {([30, 90, 180] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`run-range-btn${rangeDays === d ? ' run-range-btn-active' : ''}`}
                onClick={() => onRangeChange(d)}
                aria-pressed={rangeDays === d}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="run-hero-metrics">
          <HeroMetric
            label="Avg pace"
            value={week.avgPaceMinPerKm != null ? formatPace(week.avgPaceMinPerKm).replace('/km', '') : '—'}
            unit={week.avgPaceMinPerKm != null ? '/km' : undefined}
            accent="pace"
          />
          <HeroMetric
            label="Avg HR"
            value={week.avgHr != null ? String(week.avgHr) : '—'}
            unit={week.avgHr != null ? 'bpm' : undefined}
            accent="hr"
          />
          <HeroMetric
            label={`${rangeDays}-day distance`}
            value={period.distanceKm > 0 ? String(period.distanceKm) : '—'}
            unit={period.distanceKm > 0 ? 'km' : undefined}
            accent="distance"
          />
          <HeroMetric
            label={`${rangeDays}-day runs`}
            value={String(period.runs)}
            sub={period.avgPaceMinPerKm != null ? `avg ${formatPace(period.avgPaceMinPerKm)}` : undefined}
            accent="runs"
          />
        </div>
      </div>
    </section>
  );
}

function HeroMetric({
  label,
  value,
  unit,
  sub,
  accent,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  accent: 'pace' | 'hr' | 'distance' | 'runs';
}) {
  return (
    <div className={`run-hero-metric run-hero-metric-${accent}`}>
      <span className="run-hero-metric-label">{label}</span>
      <span className="run-hero-metric-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {sub && <span className="run-hero-metric-sub">{sub}</span>}
    </div>
  );
}
