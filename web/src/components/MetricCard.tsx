import { ProgressBar } from '../components/ProgressBar';

function asNumber(value: number | string): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function MetricCard({
  label,
  current,
  target,
  unit,
  remaining,
  variant = 'default',
  hideProgress = false,
  subtitle,
}: {
  label: string;
  current: number | string;
  target: number | string;
  unit: string;
  remaining?: number | string;
  variant?: 'default' | 'protein' | 'strain';
  hideProgress?: boolean;
  subtitle?: string;
}) {
  const currentN = asNumber(current);
  const targetN = asNumber(target);
  const pct = targetN > 0 ? Math.min(100, Math.round((currentN / targetN) * 100)) : 0;
  const displayValue = Number.isInteger(currentN) ? String(currentN) : currentN.toFixed(1);

  return (
    <div className="metric-card">
      <div className="metric-header">
        <span className="metric-label">{label}</span>
        {!hideProgress && <span className="metric-pct">{pct}%</span>}
        {hideProgress && <span className="metric-pct">{displayValue}{unit}</span>}
      </div>
      {!hideProgress && <ProgressBar value={pct} variant={variant} />}
      <div className="metric-values">
        <span>
          {displayValue}{unit}
          {!hideProgress && targetN > 0 && (
            <span className="metric-muted"> / {targetN}{unit}</span>
          )}
        </span>
        {remaining != null && (
          <span className="metric-remaining">{asNumber(remaining)}{unit} remaining</span>
        )}
        {subtitle && <span className="metric-muted">{subtitle}</span>}
      </div>
    </div>
  );
}
