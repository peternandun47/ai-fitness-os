import { MacroBar } from '../MacroBar';
import type { NutritionWeekBucket } from './nut-weekly';

function deltaTone(delta: number): 'up' | 'down' | 'flat' {
  if (Math.abs(delta) < 0.5) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

function formatDeltaNum(delta: number, unit = ''): string {
  const sign = delta > 0 ? '+' : '';
  const rounded = Math.abs(delta) < 10 ? Math.round(delta * 10) / 10 : Math.round(delta);
  return `${sign}${rounded}${unit}`;
}

function macroDelta(thisWeek: number, lastWeek: number | null | undefined): number | null {
  if (lastWeek == null || lastWeek <= 0 || thisWeek <= 0) return null;
  return Math.round((thisWeek - lastWeek) * 10) / 10;
}

export function NutritionHero({
  weeks,
  weeklyCalorieTarget,
}: {
  weeks: NutritionWeekBucket[];
  weeklyCalorieTarget?: number | null;
}) {
  const thisWeek = weeks[weeks.length - 1];
  const lastWeek = weeks.length >= 2 ? weeks[weeks.length - 2] : null;

  const calDelta =
    lastWeek && lastWeek.totalCalories > 0 && thisWeek.totalCalories > 0
      ? thisWeek.totalCalories - lastWeek.totalCalories
      : thisWeek.calorieDelta;

  const weeklyCalGoal =
    weeklyCalorieTarget != null && weeklyCalorieTarget > 0
      ? weeklyCalorieTarget * 7
      : null;

  const macros = [
    {
      label: 'Calories',
      value: thisWeek.totalCalories > 0 ? thisWeek.totalCalories.toLocaleString() : '—',
      unit: thisWeek.totalCalories > 0 ? 'kcal' : undefined,
      delta: calDelta,
      deltaUnit: ' kcal',
      sub: lastWeek?.totalCalories ? `last wk ${lastWeek.totalCalories.toLocaleString()}` : undefined,
    },
    {
      label: 'Protein',
      value: thisWeek.totalProtein > 0 ? String(thisWeek.totalProtein) : '—',
      unit: thisWeek.totalProtein > 0 ? 'g' : undefined,
      delta: macroDelta(thisWeek.totalProtein, lastWeek?.totalProtein),
      deltaUnit: 'g',
      sub: lastWeek?.totalProtein ? `last wk ${lastWeek.totalProtein}g` : undefined,
    },
    {
      label: 'Fat',
      value: thisWeek.totalFat > 0 ? String(thisWeek.totalFat) : '—',
      unit: thisWeek.totalFat > 0 ? 'g' : undefined,
      delta: macroDelta(thisWeek.totalFat, lastWeek?.totalFat),
      deltaUnit: 'g',
      sub: lastWeek?.totalFat ? `last wk ${lastWeek.totalFat}g` : undefined,
    },
    {
      label: 'Carbs',
      value: thisWeek.totalCarbs > 0 ? String(thisWeek.totalCarbs) : '—',
      unit: thisWeek.totalCarbs > 0 ? 'g' : undefined,
      delta: macroDelta(thisWeek.totalCarbs, lastWeek?.totalCarbs),
      deltaUnit: 'g',
      sub: lastWeek?.totalCarbs ? `last wk ${lastWeek.totalCarbs}g` : undefined,
    },
    {
      label: 'Fiber',
      value: thisWeek.totalFiber > 0 ? String(thisWeek.totalFiber) : '—',
      unit: thisWeek.totalFiber > 0 ? 'g' : undefined,
      delta: macroDelta(thisWeek.totalFiber, lastWeek?.totalFiber),
      deltaUnit: 'g',
      sub: lastWeek?.totalFiber ? `last wk ${lastWeek.totalFiber}g` : undefined,
    },
    {
      label: 'Protein hit',
      value: thisWeek.daysLogged > 0 ? `${thisWeek.proteinHitRate}%` : '—',
      unit: undefined,
      delta:
        lastWeek && lastWeek.daysLogged > 0 && thisWeek.daysLogged > 0
          ? thisWeek.proteinHitRate - lastWeek.proteinHitRate
          : null,
      deltaUnit: '%',
      sub: lastWeek?.daysLogged ? `last wk ${lastWeek.proteinHitRate}%` : undefined,
    },
  ] as const;

  return (
    <section className="nut-dash-hero" aria-label="Nutrition summary this week">
      <div className="nut-dash-hero-ambient" aria-hidden />
      <div className="nut-dash-hero-glow" aria-hidden />

      <div className="nut-dash-hero-inner">
        <div className="nut-wow-band">
          <h2 className="nut-wow-band-title">Intake this week</h2>
          <div className="nut-wow-grid nut-wow-grid-macros">
            {macros.map((m) => (
              <WowCell
                key={m.label}
                label={m.label}
                value={m.value}
                unit={m.unit}
                delta={
                  m.delta != null && m.delta !== 0
                    ? formatDeltaNum(m.delta, m.deltaUnit)
                    : null
                }
                tone={deltaTone(m.delta ?? 0)}
                sub={m.sub}
              />
            ))}
          </div>
        </div>

        {weeklyCalGoal != null && thisWeek.totalCalories > 0 && (
          <div className="nut-dash-hero-targets">
            <MacroBar
              label="Weekly calories"
              current={thisWeek.totalCalories}
              target={weeklyCalGoal}
              unit=" kcal"
              color="var(--nut-accent-bright)"
              remaining={
                thisWeek.totalCalories < weeklyCalGoal
                  ? weeklyCalGoal - thisWeek.totalCalories
                  : undefined
              }
              status={
                thisWeek.totalCalories >= weeklyCalGoal * 0.95 &&
                thisWeek.totalCalories <= weeklyCalGoal * 1.05
                  ? 'win'
                  : thisWeek.totalCalories > weeklyCalGoal * 1.08
                    ? 'over'
                    : 'neutral'
              }
              statusLabel={
                thisWeek.totalCalories > weeklyCalGoal * 1.08
                  ? `${(thisWeek.totalCalories - weeklyCalGoal).toLocaleString()} kcal over 7× daily`
                  : undefined
              }
            />
          </div>
        )}
      </div>
    </section>
  );
}

function WowCell({
  label,
  value,
  unit,
  delta,
  tone,
  sub,
}: {
  label: string;
  value: string;
  unit?: string;
  delta: string | null;
  tone: 'up' | 'down' | 'flat';
  sub?: string;
}) {
  return (
    <div className="nut-wow-cell">
      <span className="nut-wow-label">{label}</span>
      <span className="nut-wow-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {delta && <span className={`nut-wow-delta nut-wow-delta-${tone}`}>{delta}</span>}
      {sub && <span className="nut-wow-sub">{sub}</span>}
    </div>
  );
}
