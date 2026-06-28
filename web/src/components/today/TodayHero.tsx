import type { CalorieBurnSummary, EnergyBalance } from '../../lib/api';
import { ProgressRing } from '../ProgressRing';
import { HeroSurface, RingCell, RingDock } from '../ui/HeroSurface';
import { useHeroRingDimensions } from '../ui/useRingSize';
import { CalorieBurnBreakdown } from './CalorieBurnBreakdown';
import { EnergyBalanceBar } from './EnergyBalanceBar';

export function TodayHero({
  verdict,
  headline,
  energyBalance,
  calorieBurn,
  nutrition,
  readiness,
  recoveryScore,
  strainToday,
  strainScore,
  strainMax,
  whoopConnected,
  briefLoading = false,
  syncing = false,
}: {
  verdict: string;
  headline: string;
  energyBalance: EnergyBalance;
  calorieBurn: CalorieBurnSummary;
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
  briefLoading?: boolean;
  syncing?: boolean;
}) {
  const { size: ringSize, diameter: ringDiameter } = useHeroRingDimensions();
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
      detail:
        nutrition.caloriesEaten > 0
          ? `${nutrition.caloriesEaten} eaten`
          : `${nutrition.caloriesTarget} budget`,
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
      detail:
        nutrition.proteinEaten > 0
          ? `${nutrition.proteinEaten}g eaten`
          : `${nutrition.proteinTarget}g target`,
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
      centerText: recovery != null ? undefined : '-',
      detail: recovery != null ? 'WHOOP' : whoopConnected && syncing ? 'Syncing…' : whoopConnected ? 'Syncing…' : 'Connect WHOOP',
    },
    {
      key: 'strain' as const,
      label: 'Strain',
      current: strain ?? 0,
      target: strainMax,
      unit: '',
      color: 'var(--metric-strain)',
      centerMode: 'current' as const,
      centerText: strain != null ? undefined : '-',
      detail: strain != null ? `of ${strainMax}` : whoopConnected && syncing ? 'Syncing…' : whoopConnected ? 'Syncing…' : 'Connect WHOOP',
    },
  ];

  return (
    <HeroSurface
      verdict={verdict}
      headline={headline}
      headlineClassName={briefLoading ? 'tod-hero-headline-loading' : undefined}
      belowHeadline={<EnergyBalanceBar balance={energyBalance} burn={calorieBurn} />}
      collapsibleHeadline
    >
      <RingDock footer={<CalorieBurnBreakdown burn={calorieBurn} energyBalance={energyBalance} />}>
        {rings.map((ring, i) => (
          <RingCell key={ring.key} metric={ring.key} stagger={i as 0 | 1 | 2 | 3}>
            <ProgressRing
              label={ring.label}
              current={ring.current}
              target={ring.target}
              unit={ring.unit}
              color={ring.color}
              size={ringSize}
              diameter={ringDiameter}
              centerMode={ring.centerMode}
              centerText={ring.centerText}
              detail={ring.detail}
              variant="hero"
            />
          </RingCell>
        ))}
      </RingDock>
    </HeroSurface>
  );
}
