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
  className = '',
  hideLabel = false,
  variant = 'default',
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
}) {
  const [mounted, setMounted] = useState(false);
  const currentN = asNumber(current);
  const targetN = asNumber(target);
  const { px, stroke, fontSize } = SIZE_MAP[size];
  const radius = (px - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = targetN > 0 ? Math.min(100, (currentN / targetN) * 100) : 0;
  const offset = circumference - (pct / 100) * circumference;

  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);

  let centerValue: string;
  if (centerText != null) {
    centerValue = centerText;
  } else if (centerMode === 'percent') {
    centerValue = `${Math.round(pct)}`;
  } else if (centerMode === 'current') {
    centerValue = Number.isInteger(currentN) ? String(currentN) : currentN.toFixed(1);
  } else {
    const remaining = Math.max(0, targetN - currentN);
    centerValue = Number.isInteger(remaining) ? String(remaining) : remaining.toFixed(1);
  }

  const centerUnit = centerText != null ? '' : centerMode === 'percent' ? '%' : unit;
  const displayOffset = mounted ? offset : circumference;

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
