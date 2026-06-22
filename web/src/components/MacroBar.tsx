export function MacroBar({
  label,
  current,
  target,
  unit,
  color,
  remaining,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
  color: string;
  remaining?: number;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  return (
    <div className="macro-bar">
      <div className="macro-bar-head">
        <span className="macro-bar-label">{label}</span>
        <span className="macro-bar-values">
          <strong>{current}</strong>
          <span className="macro-bar-muted"> / {target}{unit}</span>
          {remaining != null && (
            <span className="macro-bar-remaining"> · {remaining}{unit} left</span>
          )}
        </span>
      </div>
      <div className="macro-bar-track">
        <div className="macro-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}
