export function ProgressBar({
  value,
  variant = 'default',
}: {
  value: number;
  variant?: 'default' | 'protein' | 'strain';
}) {
  return (
    <div className="progress-track">
      <div
        className={`progress-fill${variant === 'protein' ? ' protein' : ''}${variant === 'strain' ? ' strain' : ''}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
