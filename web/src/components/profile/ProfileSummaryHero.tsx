import { phaseLabel } from './profile-utils';

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMetric(value: string | number | null) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString(undefined, { maximumFractionDigits: 2 }) : null;
}

export function ProfileSummaryHero({
  phaseType,
  weightKg,
  targetWeightKg,
  targetDate,
  baseCalories,
  baseProtein,
  weightLoggedAt,
}: {
  phaseType: string;
  weightKg: number | null;
  targetWeightKg: string;
  targetDate: string;
  baseCalories: string;
  baseProtein: string;
  weightLoggedAt: string | null;
}) {
  const target = targetWeightKg ? Number(targetWeightKg) : null;
  const gap = weightKg != null && target != null ? Math.abs(weightKg - target) : null;
  const metrics = [
    { label: 'Last weigh-in', value: weightKg, unit: 'kg', detail: weightLoggedAt ? formatDate(weightLoggedAt) : undefined },
    { label: 'Target weight', value: target, unit: 'kg', detail: targetDate ? formatDate(targetDate + 'T12:00:00') : undefined },
    { label: 'Base calories', value: baseCalories, unit: 'kcal' },
    { label: 'Daily protein', value: baseProtein, unit: 'g' },
  ];

  return (
    <section className="profile-overview" aria-label="Saved plan">
      <div className="profile-overview-main">
        <span className="profile-overview-label">Current phase</span>
        <h2>{phaseLabel(phaseType)}</h2>
        {gap != null && <p>{gap < 0.05 ? 'At target weight' : `${formatMetric(gap)} kg to target`}</p>}
        <a href="#profile-goals">Review goal <span aria-hidden>↗</span></a>
      </div>
      <dl className="profile-hero-grid">
        {metrics.map(({ label, value, unit, detail }) => {
          const formatted = formatMetric(value);
          return (
            <div key={label} className="profile-stat-card">
              <dt className="profile-stat-label">{label}</dt>
              <dd className="profile-stat-value">
                {formatted == null ? <span className="profile-stat-empty">—</span> : <>{formatted}<span className="profile-stat-unit">{unit}</span></>}
              </dd>
              {detail && <dd className="profile-stat-meta">{detail}</dd>}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
