import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import type { ProfileTimelineResponse } from '../../lib/api';
import { formatShortDate, formatSignedKg } from './progress-utils';

const ranges = [14, 30, null] as const;
const chartTicks = [20, 50, 80];
type Range = typeof ranges[number];
const dayMs = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / dayMs;

export function ProgressSummaryHero({ timeline }: { timeline: ProfileTimelineResponse }) {
  const [range, setRange] = useState<Range>(30);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const { currentWeightKg, targetWeightKg, weightSeries } = timeline;
  const latest = weightSeries[weightSeries.length - 1];
  const today = dayNumber(timeline.range.today || latest?.date || '');
  const points = range === null ? weightSeries : weightSeries.filter(({ date }) => dayNumber(date) >= today - range + 1);
  const first = points[0];
  const last = points[points.length - 1];
  const change = points.length > 1 ? last.kg - first.kg : null;
  const targetGap = targetWeightKg != null && currentWeightKg != null
    ? currentWeightKg - targetWeightKg
    : null;
  const goalDetail = targetGap == null ? null : Math.abs(targetGap) < 0.05
    ? 'At target'
    : `${Math.abs(targetGap).toFixed(1)} kg ${targetGap > 0 ? 'above' : 'below'} target`;

  const activeIndex = points.findIndex(({ date }) => date === selectedDate);
  const selectedIndex = activeIndex >= 0 ? activeIndex : points.length - 1;

  const firstDay = first ? dayNumber(first.date) : 0;
  const daySpan = last ? Math.max(dayNumber(last.date) - firstDay, 1) : 1;
  const min = Math.min(...points.map(({ kg }) => kg));
  const max = Math.max(...points.map(({ kg }) => kg));
  const padding = Math.max((max - min) * 0.16, 0.25);
  const plot = points.map(({ date, kg }) => ({
    x: 3 + 94 * (dayNumber(date) - firstDay) / daySpan,
    y: 100 * (max + padding - kg) / (max - min + padding * 2),
  }));
  const selected = points[selectedIndex];
  const marker = plot[selectedIndex];

  function selectPoint(event: MouseEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = 100 * (event.clientX - bounds.left) / bounds.width;
    const nearest = plot.reduce((best, point, index) =>
      Math.abs(point.x - x) < Math.abs(plot[best].x - x) ? index : best, 0);
    setSelectedDate(points[nearest].date);
  }

  return (
    <section className="progress-trend" aria-labelledby="progress-trend-title">
      <header className="progress-trend-header">
        <h2 id="progress-trend-title">Weight trend</h2>
        <div className="progress-ranges" role="group" aria-label="Weight trend range">
          {ranges.map((days) => (
            <button key={days ?? 'all'} type="button" aria-pressed={range === days} onClick={() => {
              setRange(days);
              setSelectedDate(null);
            }}>
              {days == null ? 'All shown' : `${days} days`}
            </button>
          ))}
        </div>
      </header>

      <dl className="progress-trend-stats">
        <div className="progress-trend-latest">
          <dt>Latest weight</dt>
          <dd>{currentWeightKg == null ? '—' : <>{currentWeightKg.toFixed(1)} <small>kg</small></>}</dd>
          {latest?.kg === currentWeightKg && <span>{formatShortDate(latest.date)}</span>}
        </div>
        <div>
          <dt>Change in range</dt>
          <dd>{formatSignedKg(change)}</dd>
          {change != null && <span>{points.length} weigh-ins</span>}
        </div>
        <div>
          <dt>Goal weight</dt>
          <dd>{targetWeightKg == null ? <Link to="/profile">Set a goal</Link> : `${targetWeightKg.toFixed(1)} kg`}</dd>
          {goalDetail && <span>{goalDetail}</span>}
        </div>
      </dl>

      {first && last && selected && marker && points.length > 1 ? (
        <div className="progress-plot">
          <div className="progress-plot-area">
            <div className="progress-plot-scale" aria-hidden>
              {chartTicks.map((y) => (
                <span key={y} style={{ top: `${y}%` }}>
                  {(max + padding - (max - min + padding * 2) * y / 100).toFixed(1)}
                </span>
              ))}
            </div>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
              aria-label={`Logged weights from ${formatShortDate(first.date)} to ${formatShortDate(last.date)}. Change ${formatSignedKg(change)}.`}
              onClick={selectPoint}>
              {chartTicks.map((y) => <line key={y} className="progress-plot-grid" x1="0" x2="100" y1={y} y2={y} vectorEffect="non-scaling-stroke" />)}
              <line className="progress-plot-cursor" x1={marker.x} x2={marker.x} y1={0} y2={100} vectorEffect="non-scaling-stroke" />
              <polyline className="progress-plot-line" points={plot.map(({ x, y }) => `${x},${y}`).join(' ')} vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="progress-plot-dot" style={{ left: `${marker.x}%`, top: `${marker.y}%` }} aria-hidden />
          </div>
          <div className="progress-plot-dates" aria-hidden><span>{formatShortDate(first.date)}</span><span>{formatShortDate(last.date)}</span></div>
          <label className="progress-point-selector">
            <span>Explore weigh-ins</span>
            <input type="range" min={0} max={points.length - 1} value={selectedIndex}
              aria-valuetext={`${formatShortDate(selected.date)}, ${selected.kg.toFixed(1)} kilograms`}
              onChange={(event) => setSelectedDate(points[Number(event.target.value)].date)} />
            <output>{formatShortDate(selected.date)} · {selected.kg.toFixed(1)} kg</output>
          </label>
        </div>
      ) : (
        <p className="progress-trend-empty">
          {points.length === 1 ? `${points[0].kg.toFixed(1)} kg on ${formatShortDate(points[0].date)}. A second weigh-in will show the change.`
            : weightSeries.length > 0 ? 'No weigh-ins in this range. Try a longer range.' : 'Log a weigh-in to start your trend.'}
        </p>
      )}
    </section>
  );
}
