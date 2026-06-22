export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  tone?: 'neutral' | 'good' | 'warn' | 'danger';
}) {
  return (
    <div className={`stat-tile stat-tile-${tone}`}>
      <span className="stat-tile-label">{label}</span>
      <span className="stat-tile-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {hint && <span className="stat-tile-hint">{hint}</span>}
    </div>
  );
}
