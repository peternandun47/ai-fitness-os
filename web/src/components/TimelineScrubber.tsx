import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { underscoreToSpace } from '../lib/string-utils';
import type {
  ProfileTimelineEvent,
  ProfileTimelinePhaseBand,
  ProfileTimelineRange,
} from '../lib/api';

const PHASE_LABELS: Record<string, string> = {
  recomp: 'Recomp',
  cut: 'Cut',
  lean_bulk: 'Lean bulk',
  maintain: 'Maintain',
};

const EVENT_LANE: Record<ProfileTimelineEvent['type'], number> = {
  weekly_review: 0,
  weight: 1,
  phase: 2,
  target_change: 3,
  onboarding: 2,
};

type HoverState =
  | { kind: 'weight'; date: string; kg: number; projected?: boolean; x: number; y: number }
  | { kind: 'event'; event: ProfileTimelineEvent; x: number; y: number }
  | { kind: 'phase'; band: ProfileTimelinePhaseBand; x: number; y: number };

export function TimelineScrubber({
  range,
  phaseBands,
  weightSeries,
  weightProjection,
  events,
  targetWeightKg,
}: {
  range: ProfileTimelineRange;
  phaseBands: ProfileTimelinePhaseBand[];
  weightSeries: Array<{ date: string; kg: number }>;
  weightProjection: Array<{ date: string; kg: number }>;
  events: ProfileTimelineEvent[];
  targetWeightKg: number | null;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<HoverState | null>(null);

  const todayIso = range.today || range.end;
  const trackWidth = Math.max(range.months * 200, 600);
  const chartHeight = 200;
  const padX = 16;
  const padY = 16;
  const phasesHeight = 36;
  const phasesGap = 4;

  const spanMs = useMemo(() => dateMs(range.end) - dateMs(range.start), [range.end, range.start]);

  const xAt = useCallback(
    (iso: string) => {
      const ratio = (dateMs(iso) - dateMs(range.start)) / Math.max(spanMs, 1);
      return padX + Math.min(1, Math.max(0, ratio)) * (trackWidth - padX * 2);
    },
    [range.start, spanMs, trackWidth]
  );

  const chart = useMemo(() => {
    const historical = weightSeries.filter((p) => p.date <= todayIso);
    const projected = weightProjection.filter((p) => p.date >= todayIso);
    const allWeights = [...historical, ...projected.slice(projected[0]?.date === todayIso ? 1 : 0)];

    if (allWeights.length === 0 && targetWeightKg == null) return null;

    const values = allWeights.map((p) => p.kg);
    const min = Math.min(...values, targetWeightKg ?? Infinity);
    const max = Math.max(...values, targetWeightKg ?? -Infinity);
    const padKg = Math.max((max - min) * 0.12, 0.4);
    const yMin = min - padKg;
    const yMax = max + padKg;
    const yRange = yMax - yMin || 1;

    const toPoint = (p: { date: string; kg: number }) => ({
      ...p,
      x: xAt(p.date),
      y: padY + (1 - (p.kg - yMin) / yRange) * (chartHeight - padY * 2),
    });

    const historyPoints = historical.map(toPoint);
    const projectionPoints = projected.map(toPoint);

    const targetY =
      targetWeightKg != null
        ? padY + (1 - (targetWeightKg - yMin) / yRange) * (chartHeight - padY * 2)
        : null;

    const weightTicks = buildWeightTicks(yMin, yMax);

    return {
      historyPoints,
      projectionPoints,
      targetY,
      yMin,
      yMax,
      weightTicks,
      historyLine: historyPoints.map((p) => `${p.x},${p.y}`).join(' '),
      projectionLine: projectionPoints.map((p) => `${p.x},${p.y}`).join(' '),
      todayX: xAt(todayIso),
    };
  }, [weightSeries, weightProjection, targetWeightKg, todayIso, xAt, chartHeight, padY]);

  const monthTicks = useMemo(() => buildMonthTicks(range.start, range.end), [range.start, range.end]);

  const markerEvents = useMemo(
    () => events.filter((e) => e.type !== 'weight' && e.date <= todayIso).slice(0, 48),
    [events, todayIso]
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !range.today) return;
    const todayX = xAt(range.today);
    el.scrollLeft = Math.max(0, todayX - el.clientWidth * 0.22);
  }, [trackWidth, range.today, xAt, weightSeries.length]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let dragging = false;
    let startX = 0;
    let scrollStart = 0;

    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, circle, .ptl-pin')) return;
      dragging = true;
      startX = e.clientX;
      scrollStart = el.scrollLeft;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      el.scrollLeft = scrollStart - (e.clientX - startX);
    };

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', endDrag);
      el.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  const kgToY = useCallback(
    (kg: number) => {
      if (!chart) return padY;
      const yRange = chart.yMax - chart.yMin || 1;
      return padY + (1 - (kg - chart.yMin) / yRange) * (chartHeight - padY * 2);
    },
    [chart, chartHeight, padY]
  );

  const scrubHint =
    range.futureMonths > 0
      ? `Drag or scroll · ${range.pastMonths} mo back · ${range.futureMonths} mo ahead to goal`
      : `Drag or scroll · last ${range.pastMonths} months`;

  return (
    <div className="ptl-scrub">
      <div className="ptl-scrub-head">
        <span className="ptl-scrub-title">{range.months}-month view</span>
        <span className="ptl-scrub-hint">{scrubHint}</span>
        <PhaseLegend bands={phaseBands} />
      </div>

      <div className="ptl-scrub-main">
        {chart && (
          <div
            className="ptl-scrub-y-axis"
            style={{ height: chartHeight, marginTop: phasesHeight + phasesGap }}
            aria-hidden
          >
            <span className="ptl-scrub-y-unit">kg</span>
            {chart.weightTicks.map((kg) => (
              <span
                key={kg}
                className="ptl-scrub-y-label"
                style={{ top: kgToY(kg) }}
              >
                {formatWeightTick(kg)}
              </span>
            ))}
          </div>
        )}

        <div className="ptl-scrub-viewport" ref={viewportRef}>
          <div className="ptl-scrub-track" style={{ width: trackWidth }}>
            {chart && (
              <div
                className="ptl-scrub-future"
                style={{ left: chart.todayX, width: trackWidth - chart.todayX, top: phasesHeight + phasesGap }}
                aria-hidden
              />
            )}

            <div className="ptl-scrub-phases" style={{ height: phasesHeight }}>
            {phaseBands.map((band) => {
              const left = xAt(band.startDate);
              const right = xAt(band.endDate);
              const w = Math.max(right - left, 28);
              return (
                <button
                  key={band.id}
                  type="button"
                  className={`ptl-band ptl-band--${band.phaseType}${band.isActive ? ' is-active' : ''}`}
                  style={{ left, width: w }}
                  onMouseEnter={(e) =>
                    setHover({ kind: 'phase', band, x: e.clientX, y: e.clientY })
                  }
                  onMouseLeave={() => setHover((h) => (h?.kind === 'phase' ? null : h))}
                >
                  <span className="ptl-band-label">{band.label}</span>
                </button>
              );
            })}
          </div>

          {chart && (
            <svg
              width={trackWidth}
              height={chartHeight}
              className="ptl-scrub-chart"
              role="img"
              aria-label="Weight on vertical axis over time"
            >
              {chart.weightTicks.map((kg) => {
                const y = kgToY(kg);
                return (
                  <line
                    key={kg}
                    x1={padX}
                    y1={y}
                    x2={trackWidth - padX}
                    y2={y}
                    className="ptl-scrub-weight-grid"
                  />
                );
              })}

              {monthTicks.map((tick) => (
                <line
                  key={tick.iso}
                  x1={xAt(tick.iso)}
                  y1={padY}
                  x2={xAt(tick.iso)}
                  y2={chartHeight - padY}
                  className="ptl-scrub-month-line"
                />
              ))}

              <line
                x1={chart.todayX}
                y1={padY - 4}
                x2={chart.todayX}
                y2={chartHeight - padY + 4}
                className="ptl-scrub-today"
              />

              {chart.targetY != null && (
                <line
                  x1={padX}
                  y1={chart.targetY}
                  x2={trackWidth - padX}
                  y2={chart.targetY}
                  className="ptl-scrub-target"
                />
              )}

              {chart.historyPoints.length > 1 && (
                <polyline points={chart.historyLine} className="ptl-scrub-line" />
              )}

              {chart.historyPoints.map((p) => (
                <circle
                  key={`h-${p.date}`}
                  cx={p.x}
                  cy={p.y}
                  r={5}
                  className="ptl-scrub-weight-dot"
                  onMouseEnter={(e) =>
                    setHover({ kind: 'weight', date: p.date, kg: p.kg, x: e.clientX, y: e.clientY })
                  }
                  onMouseLeave={() => setHover((h) => (h?.kind === 'weight' && !h.projected ? null : h))}
                />
              ))}

              {chart.projectionPoints.length > 1 && (
                <polyline points={chart.projectionLine} className="ptl-scrub-projection" />
              )}

              {chart.projectionPoints.slice(1).map((p) => (
                <circle
                  key={`p-${p.date}`}
                  cx={p.x}
                  cy={p.y}
                  r={4}
                  className="ptl-scrub-projection-dot"
                  onMouseEnter={(e) =>
                    setHover({
                      kind: 'weight',
                      date: p.date,
                      kg: p.kg,
                      projected: true,
                      x: e.clientX,
                      y: e.clientY,
                    })
                  }
                  onMouseLeave={() => setHover((h) => (h?.kind === 'weight' && h.projected ? null : h))}
                />
              ))}
            </svg>
          )}

          <div className="ptl-scrub-events" style={{ height: 52 }}>
            {markerEvents.map((event) => {
              const lane = EVENT_LANE[event.type];
              const x = xAt(event.date);
              return (
                <button
                  key={event.id}
                  type="button"
                  className={`ptl-pin ptl-pin--${event.type}`}
                  style={{ left: x, top: 6 + lane * 11 }}
                  onMouseEnter={(e) =>
                    setHover({ kind: 'event', event, x: e.clientX, y: e.clientY })
                  }
                  onMouseLeave={() => setHover((h) => (h?.kind === 'event' ? null : h))}
                  aria-label={event.title}
                />
              );
            })}
          </div>

          <div className="ptl-scrub-axis">
            {monthTicks.map((tick) => (
              <span
                key={tick.iso}
                className={`ptl-scrub-axis-label${tick.iso === todayIso.slice(0, 7) ? ' is-today-month' : ''}`}
                style={{ left: xAt(tick.iso) }}
              >
                {tick.label}
              </span>
            ))}
            {chart && (
              <span className="ptl-scrub-today-label" style={{ left: chart.todayX }}>
                Today
              </span>
            )}
          </div>
        </div>
      </div>
      </div>

      <div className="ptl-scrub-legend ptl-scrub-legend-chart">
        <span className="ptl-scrub-legend-item ptl-scrub-legend-actual">Logged weight</span>
        <span className="ptl-scrub-legend-item ptl-scrub-legend-projected">Projected path</span>
        <span className="ptl-scrub-legend-item ptl-scrub-legend-target">Target weight</span>
      </div>

      {hover && <ScrubTooltip hover={hover} />}
    </div>
  );
}

function PhaseLegend({ bands }: { bands: ProfileTimelinePhaseBand[] }) {
  const types = [...new Set(bands.map((b) => b.phaseType))];
  if (types.length === 0) {
    return (
      <div className="ptl-scrub-legend">
        {['recomp', 'cut', 'lean_bulk'].map((t) => (
          <span key={t} className={`ptl-scrub-legend-item ptl-scrub-legend--${t}`}>
            {PHASE_LABELS[t] ?? t}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="ptl-scrub-legend">
      {types.map((t) => (
        <span key={t} className={`ptl-scrub-legend-item ptl-scrub-legend--${t}`}>
          {PHASE_LABELS[t] ?? underscoreToSpace(t)}
        </span>
      ))}
    </div>
  );
}

function ScrubTooltip({ hover }: { hover: HoverState }) {
  let content: ReactNode;
  if (hover.kind === 'weight') {
    content = (
      <>
        <strong>
          {hover.kg.toFixed(1)} kg
          {hover.projected ? ' (projected)' : ''}
        </strong>
        <span>{formatTooltipDate(hover.date)}</span>
      </>
    );
  } else if (hover.kind === 'phase') {
    const b = hover.band;
    content = (
      <>
        <strong>{b.label}</strong>
        <span>
          {formatTooltipDate(b.startDate)} – {formatTooltipDate(b.endDate)}
        </span>
        {b.targetWeightKg != null && <span>Target {b.targetWeightKg.toFixed(1)} kg</span>}
        {b.isActive && <span className="ptl-tip-active">Current phase</span>}
      </>
    );
  } else {
    const e = hover.event;
    content = (
      <>
        <strong>{e.title}</strong>
        <span>{formatTooltipDate(e.date)}</span>
        <p>{e.summary}</p>
      </>
    );
  }

  return (
    <div
      className="ptl-scrub-tooltip"
      style={{ left: hover.x, top: hover.y }}
      role="tooltip"
    >
      {content}
    </div>
  );
}

function buildWeightTicks(yMin: number, yMax: number, count = 4): number[] {
  const range = yMax - yMin;
  if (range <= 0) return [Math.round(yMin * 10) / 10];

  const step = niceWeightStep(range / Math.max(count - 1, 1));
  const start = Math.ceil(yMin / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= yMax + step * 0.001; v += step) {
    ticks.push(Math.round(v * 10) / 10);
  }
  if (ticks.length === 0) {
    return [Math.round(yMin * 10) / 10, Math.round(yMax * 10) / 10];
  }
  return ticks;
}

function niceWeightStep(raw: number): number {
  if (raw <= 0) return 0.5;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
}

function formatWeightTick(kg: number): string {
  return Math.abs(kg - Math.round(kg)) < 0.05 ? String(Math.round(kg)) : kg.toFixed(1);
}

function buildMonthTicks(startIso: string, endIso: string) {
  const ticks: Array<{ iso: string; label: string }> = [];
  const cursor = new Date(`${startIso.slice(0, 10)}T12:00:00`);
  cursor.setDate(1);
  const end = new Date(`${endIso.slice(0, 10)}T12:00:00`);
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    ticks.push({
      iso,
      label: cursor.toLocaleDateString(undefined, { month: 'short' }),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return ticks;
}

function dateMs(iso: string): number {
  return new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
}

function formatTooltipDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
