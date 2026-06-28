import { useEffect, useState, type CSSProperties } from 'react';

type RingSize = 'xs' | 'sm' | 'hm' | 'md' | 'lg';
type CenterMode = 'remaining' | 'current' | 'percent';

const SIZE_MAP: Record<RingSize, { px: number; stroke: number; fontSize: string }> = {
  xs: { px: 48, stroke: 4, fontSize: '0.7rem' },
  sm: { px: 72, stroke: 5, fontSize: '1rem' },
  hm: { px: 84, stroke: 5.5, fontSize: '1.1rem' },
  md: { px: 96, stroke: 6, fontSize: '1.25rem' },
  lg: { px: 112, stroke: 7, fontSize: '1.5rem' },
};

function asNumber(value: number | string): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function centerTargetValue(
  currentN: number,
  targetN: number,
  pct: number,
  centerMode: CenterMode,
  centerText?: string
): number | null {
  if (centerText != null) return null;
  if (centerMode === 'percent') return Math.round(pct);
  if (centerMode === 'current') return currentN;
  return Math.max(0, targetN - currentN);
}

function formatCenterNumber(value: number, centerMode: CenterMode, currentN: number): string {
  if (centerMode === 'current' && !Number.isInteger(currentN)) return value.toFixed(1);
  return String(Math.round(value));
}

export function ProgressRing({
  label,
  current,
  target,
  unit,
  color = 'var(--accent)',
  size = 'md',
  centerMode = 'remaining',
  detail,
  centerText,
  diameter,
  className = '',
  hideLabel = false,
  variant = 'default',
  active = true,
  fillDurationMs = 400,
  fillDelayMs = 0,
  countUp = false,
}: {
  label: string;
  current: number | string;
  target: number | string;
  unit: string;
  color?: string;
  size?: RingSize;
  centerMode?: CenterMode;
  detail?: string;
  centerText?: string;
  className?: string;
  hideLabel?: boolean;
  variant?: 'default' | 'hero';
  active?: boolean;
  fillDurationMs?: number;
  fillDelayMs?: number;
  countUp?: boolean;
  /** Override rendered ring diameter (hero dock uses fluid mobile sizing). */
  diameter?: number;
}) {
  const [filled, setFilled] = useState(false);
  const [animatedCenter, setAnimatedCenter] = useState(0);
  const currentN = asNumber(current);
  const targetN = asNumber(target);
  const spec = SIZE_MAP[size];
  const px = diameter ?? spec.px;
  const scale = px / spec.px;
  const stroke = spec.stroke * scale;
  const fontSize =
    diameter != null ? `${Math.max(0.72, scale * parseFloat(spec.fontSize))}rem` : spec.fontSize;
  const radius = (px - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = targetN > 0 ? Math.min(100, (currentN / targetN) * 100) : 0;
  const offset = circumference - (pct / 100) * circumference;
  const centerTarget = centerTargetValue(currentN, targetN, pct, centerMode, centerText);

  useEffect(() => {
    if (!active) {
      setFilled(false);
      setAnimatedCenter(0);
      return;
    }

    let fillRaf = 0;
    const fillTimer = window.setTimeout(() => {
      fillRaf = requestAnimationFrame(() => setFilled(true));
    }, fillDelayMs);

    return () => {
      window.clearTimeout(fillTimer);
      cancelAnimationFrame(fillRaf);
    };
  }, [active, fillDelayMs]);

  useEffect(() => {
    if (!active || !countUp || centerTarget == null) {
      setAnimatedCenter(centerTarget ?? 0);
      return;
    }

    setAnimatedCenter(0);
    let raf = 0;
    const startTimer = window.setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / fillDurationMs);
        const eased = 1 - (1 - t) ** 3;
        setAnimatedCenter(centerTarget * eased);
        if (t < 1) raf = requestAnimationFrame(tick);
        else setAnimatedCenter(centerTarget);
      };
      raf = requestAnimationFrame(tick);
    }, fillDelayMs);

    return () => {
      window.clearTimeout(startTimer);
      cancelAnimationFrame(raf);
    };
  }, [active, countUp, centerTarget, fillDelayMs, fillDurationMs]);

  let centerValue: string;
  if (centerText != null) {
    centerValue = centerText;
  } else if (countUp && centerTarget != null) {
    centerValue = formatCenterNumber(animatedCenter, centerMode, currentN);
  } else if (centerMode === 'percent') {
    centerValue = `${Math.round(pct)}`;
  } else if (centerMode === 'current') {
    centerValue = Number.isInteger(currentN) ? String(currentN) : currentN.toFixed(1);
  } else {
    const remaining = Math.max(0, targetN - currentN);
    centerValue = Number.isInteger(remaining) ? String(remaining) : remaining.toFixed(1);
  }

  const centerUnit = centerText != null ? '' : centerMode === 'percent' ? '%' : unit;
  const displayOffset = filled ? offset : circumference;

  return (
    <div
      className={`progress-ring progress-ring-${size}${variant === 'hero' ? ' progress-ring-hero' : ''} ${className}`.trim()}
      style={{ '--ring-accent': color } as CSSProperties}
    >
      <div className="progress-ring-svg-wrap" style={{ width: px, height: px }}>
        <svg className="progress-ring-svg" width={px} height={px} aria-hidden>
          <circle
            className="progress-ring-track"
            cx={px / 2}
            cy={px / 2}
            r={radius}
            strokeWidth={stroke}
          />
          <circle
            className="progress-ring-fill"
            cx={px / 2}
            cy={px / 2}
            r={radius}
            strokeWidth={stroke}
            stroke={color}
            strokeDasharray={circumference}
            strokeDashoffset={displayOffset}
            style={{
              transitionDuration: `${fillDurationMs}ms`,
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </svg>
        <div className="progress-ring-center">
          <span
            className={`progress-ring-value ui-metric${centerText != null && size === 'xs' ? ' progress-ring-value-compact' : ''}${centerText != null && size !== 'xs' ? ' progress-ring-value-muted' : ''}`}
            style={{ fontSize: centerText != null && size === 'xs' ? fontSize : centerText != null ? '0.82rem' : fontSize }}
          >
            {centerValue}
          </span>
          {centerUnit && <span className="progress-ring-unit">{centerUnit}</span>}
        </div>
      </div>
      {!hideLabel && label && <span className="progress-ring-label">{label}</span>}
      {detail && !hideLabel && <span className="progress-ring-detail">{detail}</span>}
    </div>
  );
}
