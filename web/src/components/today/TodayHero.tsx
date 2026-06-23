import type { EnergyBalance } from '../../lib/api';
import { ProgressRing } from '../ProgressRing';
import { HeroSurface, RingCell, RingDock } from '../ui/HeroSurface';
import { useRingSize } from '../ui/useRingSize';
import { EnergyBalanceBar } from './EnergyBalanceBar';

export function TodayHero({
  verdict,
  headline,
  energyBalance,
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
  energyBalance: EnergyBalance;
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
  const ringSize = useRingSize();
  const recovery = readiness.whoopRecoveryPct ?? recoveryScore ?? null;
  const strain = strainToday ?? strainScore ?? null;

  const rings = [
    {
      key: 'calories' as const,
      label: 'Calories',
      current: nutrition.caloriesEaten,
      target: nutrition.caloriesTarget,
      unit: 'kcal',
      color: 'var(--metric-calories)',
      centerMode: 'remaining' as const,
      detail: `${nutrition.caloriesRemaining} left`,
      centerText: undefined as string | undefined,
    },
    {
      key: 'protein' as const,
      label: 'Protein',
      current: nutrition.proteinEaten,
      target: nutrition.proteinTarget,
      unit: 'g',
      color: 'var(--metric-protein)',
      centerMode: 'remaining' as const,
      detail: `${nutrition.proteinRemaining}g left`,
      centerText: undefined,
    },
    {
      key: 'recovery' as const,
      label: 'Recovery',
      current: recovery ?? 0,
      target: 100,
      unit: '%',
      color: 'var(--metric-recovery)',
      centerMode: 'current' as const,
      centerText: recovery != null ? undefined : 'n/a',
      detail: recovery == null && whoopConnected ? 'syncing' : undefined,
    },
    {
      key: 'strain' as const,
      label: 'Strain',
      current: strain ?? 0,
      target: strainMax,
      unit: '',
      color: 'var(--metric-strain)',
      centerMode: 'current' as const,
      centerText: strain != null ? undefined : 'n/a',
      detail: strain != null ? `of ${strainMax}` : whoopConnected ? 'syncing' : 'connect WHOOP',
    },
  ];

  return (
    <HeroSurface
      verdict={verdict}
      headline={headline}
      belowHeadline={<EnergyBalanceBar balance={energyBalance} />}
    >
      <RingDock>
        {rings.map((ring, i) => (
          <RingCell key={ring.key} metric={ring.key} stagger={i as 0 | 1 | 2 | 3}>
            <ProgressRing
              label={ring.label}
              current={ring.current}
              target={ring.target}
              unit={ring.unit}
              color={ring.color}
              size={ringSize}
              centerMode={ring.centerMode}
              centerText={ring.centerText}
              detail={ring.detail}
            />
          </RingCell>
        ))}
      </RingDock>
    </HeroSurface>
  );
}
