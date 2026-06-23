type SleepStages = {
  remMin: number | null;
  deepMin: number | null;
  lightMin: number | null;
  awakeMin: number | null;
  inBedMin: number | null;
};

const STAGE_META: Array<{
  key: keyof Pick<SleepStages, 'deepMin' | 'remMin' | 'lightMin' | 'awakeMin'>;
  label: string;
  className: string;
}> = [
  { key: 'deepMin', label: 'Deep', className: 'tod-sleep-deep' },
  { key: 'remMin', label: 'REM', className: 'tod-sleep-rem' },
  { key: 'lightMin', label: 'Light', className: 'tod-sleep-light' },
  { key: 'awakeMin', label: 'Awake', className: 'tod-sleep-awake' },
];

function formatDuration(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function SleepStagesBar({
  stages,
  dateLabel,
}: {
  stages: SleepStages;
  dateLabel?: string;
}) {
  const segments = STAGE_META.map((meta) => ({
    ...meta,
    min: stages[meta.key] ?? 0,
  })).filter((s) => s.min > 0);

  const asleepMin = segments
    .filter((s) => s.key !== 'awakeMin')
    .reduce((sum, s) => sum + s.min, 0);
  const totalMin =
    stages.inBedMin ??
    segments.reduce((sum, s) => sum + s.min, 0);

  if (totalMin <= 0 && segments.length === 0) return null;

  const stackTotal = segments.reduce((sum, s) => sum + s.min, 0) || 1;

  return (
    <div className="tod-sleep-stages">
      <div className="tod-sleep-stages-head">
        <div className="tod-sleep-stages-heading">
          <span className="tod-sleep-stages-title">Sleep architecture</span>
          {dateLabel ? <span className="tod-sleep-stages-date">{dateLabel}</span> : null}
        </div>
        <span className="tod-sleep-stages-total">
          {asleepMin > 0 ? `${formatDuration(asleepMin)} asleep` : formatDuration(totalMin)}
        </span>
      </div>

      <div className="tod-sleep-stack" role="img" aria-label="Sleep stage breakdown">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className={`tod-sleep-seg ${seg.className}`}
            style={{ width: `${(seg.min / stackTotal) * 100}%` }}
            title={`${seg.label}: ${formatDuration(seg.min)}`}
          />
        ))}
      </div>

      <div className="tod-sleep-legend">
        {STAGE_META.map((meta) => {
          const min = stages[meta.key];
          if (min == null || min <= 0) return null;
          return (
            <div key={meta.key} className="tod-sleep-legend-item">
              <i className={`tod-sleep-dot ${meta.className}`} aria-hidden />
              <span className="tod-sleep-legend-label">{meta.label}</span>
              <span className="tod-sleep-legend-value">{formatDuration(min)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
