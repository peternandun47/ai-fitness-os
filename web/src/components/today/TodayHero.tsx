import { ProgressRing } from '../ProgressRing';

const VERDICT_LABELS: Record<string, string> = {
  allowed: 'Clear to train',
  allowed_with_limits: 'Train with limits',
  blocked: 'Activity blocked',
  rest_only: 'Rest only',
};

function VerdictBadge({ verdict }: { verdict: string }) {
  const label = VERDICT_LABELS[verdict] ?? verdict.replace(/_/g, ' ');
  return <span className={`tod-verdict tod-verdict-${verdict}`}>{label}</span>;
}

export function TodayHero({
  verdict,
  headline,
  priorityAction,
  subline,
  insights,
  nutrition,
  readiness,
  recoveryScore,
  strainToday,
  strainScore,
  strainMax,
  whoopConnected,
}: {
  verdict: string;
  headline: string;
  priorityAction?: string | null;
  subline?: string | null;
  insights: Array<{ type: string; text: string }>;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
  };
  readiness: { whoopRecoveryPct: number | null };
  recoveryScore?: number | null;
  strainToday: number | null;
  strainScore?: number | null;
  strainMax: number;
  whoopConnected?: boolean;
}) {
  const recovery = readiness.whoopRecoveryPct ?? recoveryScore ?? null;
  const strain = strainToday ?? strainScore ?? null;

  const rings = [
    {
      key: 'calories',
      label: 'Calories',
      current: nutrition.caloriesEaten,
      target: nutrition.caloriesTarget,
      unit: 'kcal',
      color: 'var(--metric-calories)',
      centerMode: 'remaining' as const,
      detail: `${nutrition.caloriesRemaining} left`,
      glow: 'calories',
    },
    {
      key: 'protein',
      label: 'Protein',
      current: nutrition.proteinEaten,
      target: nutrition.proteinTarget,
      unit: 'g',
      color: 'var(--metric-protein)',
      centerMode: 'remaining' as const,
      detail: `${nutrition.proteinRemaining}g left`,
      glow: 'protein',
    },
    {
      key: 'recovery',
      label: 'Recovery',
      current: recovery ?? 0,
      target: 100,
      unit: '%',
      color: 'var(--metric-recovery)',
      centerMode: 'current' as const,
      centerText: recovery != null ? undefined : 'n/a',
      detail: recovery == null && whoopConnected ? 'syncing' : undefined,
      glow: 'recovery',
    },
    {
      key: 'strain',
      label: 'Strain',
      current: strain ?? 0,
      target: strainMax,
      unit: '',
      color: 'var(--metric-strain)',
      centerMode: 'current' as const,
      centerText: strain != null ? undefined : 'n/a',
      detail: strain != null ? `of ${strainMax}` : whoopConnected ? 'syncing' : 'connect WHOOP',
      glow: 'strain',
    },
  ];

  return (
    <section className={`tod-hero tod-hero-${verdict}`}>
      <div className="tod-hero-ambient" aria-hidden />
      <div className="tod-hero-inner tod-hero-stacked">
        <div className="tod-hero-copy">
          <VerdictBadge verdict={verdict} />
          <h2 className="tod-headline">{headline}</h2>
          {priorityAction && <p className="tod-priority">{priorityAction}</p>}
          {subline && <p className="tod-subline">{subline}</p>}
          {insights.length > 0 && (
            <div className="tod-insights">
              {insights.map((ins, i) => (
                <span key={`${ins.type}-${i}`} className={`tod-insight tod-insight-${ins.type}`}>
                  {ins.text}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="tod-ring-dock tod-ring-dock-row">
          <div className="tod-ring-grid tod-ring-grid-4">
            {rings.map((ring) => (
              <div key={ring.key} className={`tod-ring-cell tod-ring-${ring.glow}`}>
                <ProgressRing
                  label={ring.label}
                  current={ring.current}
                  target={ring.target}
                  unit={ring.unit}
                  color={ring.color}
                  size="md"
                  centerMode={ring.centerMode}
                  centerText={'centerText' in ring ? ring.centerText : undefined}
                  detail={ring.detail}
                  className="tod-ring"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
