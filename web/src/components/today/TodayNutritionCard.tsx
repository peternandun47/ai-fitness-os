import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { MacroBar } from '../MacroBar';
import { Panel } from '../ui/Panel';

type Nutrition = TodayResponse['nutrition'];

export function TodayNutritionCard({
  nutrition,
  calorieTarget,
}: {
  nutrition: Nutrition;
  calorieTarget: number;
}) {
  const calPct =
    nutrition.caloriesTarget > 0
      ? Math.round((nutrition.caloriesEaten / nutrition.caloriesTarget) * 100)
      : 0;
  const proPct =
    nutrition.proteinTarget > 0
      ? Math.round((nutrition.proteinEaten / nutrition.proteinTarget) * 100)
      : 0;

  return (
    <Panel title="Nutrition" action="/food" actionLabel="View all" accent="calories" className="tod-tri-panel tod-tri-nutrition">
      <div className="tod-panel-hero-metrics">
        <div className="tod-panel-hero-metric tod-panel-hero-metric-cal">
          <span className="tod-panel-hero-value">{nutrition.caloriesRemaining}</span>
          <span className="tod-panel-hero-unit">kcal left</span>
          <span className="tod-panel-hero-sub">
            {nutrition.caloriesEaten} of {nutrition.caloriesTarget} eaten
          </span>
        </div>
        <div className="tod-panel-hero-metric tod-panel-hero-metric-pro">
          <span className="tod-panel-hero-value">{nutrition.proteinRemaining}g</span>
          <span className="tod-panel-hero-unit">protein left</span>
          <span className="tod-panel-hero-sub">
            {nutrition.proteinEaten}g of {nutrition.proteinTarget}g
          </span>
        </div>
      </div>

      <div className="tod-panel-bars">
        <MacroBar
          label="Calories"
          current={nutrition.caloriesEaten}
          target={nutrition.caloriesTarget}
          unit=" kcal"
          color="var(--metric-calories)"
          macroKey="calories"
        />
        <MacroBar
          label="Protein"
          current={nutrition.proteinEaten}
          target={nutrition.proteinTarget}
          unit="g"
          color="var(--metric-protein)"
          macroKey="protein"
        />
      </div>

      <div className="tod-macro-chips">
        <span className="tod-macro-chip">
          Fat <strong>{nutrition.fatEaten}g</strong>
        </span>
        <span className="tod-macro-chip">
          Carbs <strong>{nutrition.carbsEaten}g</strong>
        </span>
        <span className="tod-macro-chip tod-macro-chip-muted">
          Budget <strong>{calorieTarget}</strong> kcal
        </span>
        <span className="tod-macro-chip tod-macro-chip-muted">
          {calPct}% cal · {proPct}% pro
        </span>
      </div>

      {nutrition.meals.length > 0 ? (
        <>
          <ul className="tod-meal-feed">
            {nutrition.meals.map((m, i) => (
              <li key={i} className="tod-meal-card">
                <div className="tod-meal-card-top">
                  <span className="tod-meal-type">{m.mealType}</span>
                  <time className="tod-meal-time">{formatMealTime(m.loggedAt)}</time>
                </div>
                <p className="tod-meal-summary">{m.summary ?? 'Logged meal'}</p>
                <div className="tod-meal-macros">
                  <span>{m.calories} kcal</span>
                  <span>{m.protein}g protein</span>
                </div>
              </li>
            ))}
          </ul>
          <Link to="/food?view=weekly" className="tod-panel-foot-link">
            Nutrition history →
          </Link>
        </>
      ) : (
        <div className="tod-panel-empty">
          <p>No meals logged yet today.</p>
          <Link to="/food" className="ui-inline-link ui-empty-cta">
            Log your first meal →
          </Link>
        </div>
      )}
    </Panel>
  );
}

function formatMealTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
