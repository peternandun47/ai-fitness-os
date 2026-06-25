export type MacroBarStatus = 'win' | 'caution' | 'behind' | 'over' | 'neutral';

const STATUS_COLORS: Record<MacroBarStatus, string> = {
  win: 'var(--macro-win)',
  caution: 'var(--macro-caution)',
  behind: 'var(--macro-behind)',
  over: 'var(--macro-over)',
  neutral: 'var(--accent)',
};

const MACRO_COLORS: Record<string, string> = {
  calories: 'var(--metric-calories)',
  protein: 'var(--metric-protein)',
  fat: 'var(--metric-fat, #d97706)',
  carbs: 'var(--metric-carbs, #8b5cf6)',
  fiber: 'var(--metric-fiber, #059669)',
};

export function MacroBar({
  label,
  current,
  target,
  unit,
  color,
  remaining,
  status = 'neutral',
  statusLabel,
  macroKey,
  targetHint,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
  color?: string;
  remaining?: number;
  status?: MacroBarStatus;
  statusLabel?: string;
  macroKey?: string;
  targetHint?: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const fillColor =
    status !== 'neutral' ? STATUS_COLORS[status] : color ?? (macroKey ? MACRO_COLORS[macroKey] : undefined) ?? 'var(--accent)';

  return (
    <div className={`macro-bar macro-bar-${status}`}>
      <div className="macro-bar-head">
        <span className="macro-bar-label">
          {label}
          {statusLabel && status !== 'neutral' && (
            <span className={`macro-status-pill macro-status-${status}`}>{statusLabel}</span>
          )}
        </span>
        <span className="macro-bar-values">
          <strong>{current}</strong>
          <span className="macro-bar-muted"> / {target}{unit}</span>
          {remaining != null && (
            <span className="macro-bar-remaining"> · {remaining}{unit} left</span>
          )}
        </span>
      </div>
      <div className="macro-bar-track">
        <div
          className="macro-bar-fill"
          style={{ width: `${pct}%`, background: fillColor }}
        />
      </div>
      {targetHint && <p className="macro-bar-hint">{targetHint}</p>}
    </div>
  );
}
