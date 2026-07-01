import { phaseLabel } from './profile-utils';

function daysUntilTarget(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const end = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(end.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.max(0, Math.round((target.getTime() - today.getTime()) / 86_400_000));
}

function formatWeightLoggedAt(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
  weightKg: string;
  targetWeightKg: string;
  targetDate: string;
  baseCalories: string;
  baseProtein: string;
  weightLoggedAt: string | null;
}) {
  const weight = weightKg ? parseFloat(weightKg) : null;
  const target = targetWeightKg ? parseFloat(targetWeightKg) : null;
  const kgGap =
    weight != null && target != null && Number.isFinite(weight) && Number.isFinite(target)
      ? Math.round(Math.abs(weight - target) * 10) / 10
      : null;
  const daysLeft = daysUntilTarget(targetDate || null);
  const loggedLabel = formatWeightLoggedAt(weightLoggedAt);

  return (
    <div className="profile-hero-grid">
      <article className="profile-stat-card profile-stat-weight">
        <span className="profile-stat-label">Current weight</span>
        <p className="profile-stat-value">
          {weight != null && Number.isFinite(weight) ? (
            <>
              {weight}
              <span className="profile-stat-unit">kg</span>
            </>
          ) : (
            <span className="profile-stat-empty">Not logged</span>
          )}
        </p>
        {loggedLabel && <span className="profile-stat-meta">Updated {loggedLabel}</span>}
      </article>

      <article className="profile-stat-card profile-stat-target">
        <span className="profile-stat-label">Target</span>
        <p className="profile-stat-value">
          {target != null && Number.isFinite(target) ? (
            <>
              {target}
              <span className="profile-stat-unit">kg</span>
            </>
          ) : (
            <span className="profile-stat-empty">Set a goal</span>
          )}
        </p>
        <span className="profile-stat-meta">
          {kgGap != null ? `${kgGap} kg to go` : 'Add target weight'}
          {daysLeft != null ? ` · ${daysLeft}d left` : ''}
        </span>
      </article>

      <article className="profile-stat-card profile-stat-calories">
        <span className="profile-stat-label">Daily calories</span>
        <p className="profile-stat-value">
          {baseCalories ? (
            <>
              {baseCalories}
              <span className="profile-stat-unit">kcal</span>
            </>
          ) : (
            <span className="profile-stat-empty">Not set</span>
          )}
        </p>
        <span className="profile-stat-meta">Eat target on Today</span>
      </article>

      <article className="profile-stat-card profile-stat-protein">
        <span className="profile-stat-label">Protein</span>
        <p className="profile-stat-value">
          {baseProtein ? (
            <>
              {baseProtein}
              <span className="profile-stat-unit">g</span>
            </>
          ) : (
            <span className="profile-stat-empty">Not set</span>
          )}
        </p>
        <span className="profile-stat-meta">Daily minimum</span>
      </article>

      <article className="profile-stat-card profile-stat-phase">
        <span className="profile-stat-label">Phase</span>
        <p className="profile-stat-value profile-stat-value-text">{phaseLabel(phaseType)}</p>
        <span className="profile-stat-meta">Drives coach pacing</span>
      </article>
    </div>
  );
}
