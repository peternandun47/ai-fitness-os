import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { MacroBar } from '../MacroBar';
import { Panel } from '../ui/Panel';

type Nutrition = TodayResponse['nutrition'];

export function TodayNutritionCard({ nutrition }: { nutrition: Nutrition }) {
  return (
    <Panel title="Nutrition" action="/food" actionLabel="View all" accent="calories" className="tod-tri-panel tod-tri-nutrition">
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
          <Link to="/food/history" className="tod-panel-foot-link">
            Nutrition history →
          </Link>
        </>
      ) : (
        <div className="tod-panel-empty">
          <p>No meals logged yet today.</p>
          <Link to="/food#log-meal" className="ui-inline-link ui-empty-cta">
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
