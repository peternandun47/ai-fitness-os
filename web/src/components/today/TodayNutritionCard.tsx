import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { MacroBar } from '../MacroBar';
import { Panel } from '../ui/Panel';
import { TodayOverviewDetails } from './TodayOverviewDetails';

type Nutrition = TodayResponse['nutrition'];

export function TodayNutritionCard({ nutrition }: { nutrition: Nutrition }) {
  const { meals, caloriesEaten, caloriesTarget, caloriesRemaining, proteinEaten, proteinTarget, proteinRemaining } = nutrition;
  const calorieOverage = Math.max(0, Math.round(caloriesEaten - caloriesTarget));

  return (
    <Panel title="Nutrition" headingLevel={3} action="/chat" actionLabel="Log a meal"
      actionState={{ mealLogging: true }} accent="calories" className="tod-tri-panel tod-tri-nutrition">
      <div className="tod-panel-bars">
        <MacroBar
          label="Calories"
          current={caloriesEaten}
          target={caloriesTarget}
          unit=" kcal"
          macroKey="calories"
          status={caloriesTarget > 0 && calorieOverage > 0 ? 'over' : 'neutral'}
          targetHint={caloriesTarget <= 0 ? 'Set a calorie target in Profile' : calorieOverage > 0
            ? `${calorieOverage.toLocaleString()} kcal over target`
            : caloriesRemaining > 0 ? `${caloriesRemaining.toLocaleString()} kcal left` : 'Calorie target reached'}
        />
        <MacroBar
          label="Protein"
          current={proteinEaten}
          target={proteinTarget}
          unit=" g"
          macroKey="protein"
          targetHint={proteinTarget <= 0 ? 'Set a protein target in Profile'
            : proteinRemaining > 0 ? `${proteinRemaining.toLocaleString()} g left` : 'Protein target reached'}
        />
      </div>

      {meals.length > 0 ? (
        <TodayOverviewDetails label={`${meals.length} ${meals.length === 1 ? 'meal' : 'meals'} logged today`}>
          <div className="tod-macro-chips">
            <span className="tod-macro-chip">Fat <strong>{nutrition.fatEaten} g</strong></span>
            <span className="tod-macro-chip">Carbs <strong>{nutrition.carbsEaten} g</strong></span>
          </div>
          <ul className="tod-meal-feed">
            {meals.slice().reverse().map((meal, i) => (
              <li key={`${meal.loggedAt}-${i}`} className="tod-meal-card">
                <div className="tod-meal-card-top">
                  <span className="tod-meal-type">{meal.mealType}</span>
                  <time className="tod-meal-time" dateTime={meal.loggedAt}>{formatMealTime(meal.loggedAt)}</time>
                </div>
                <p className="tod-meal-summary">{meal.summary ?? 'Logged meal'}</p>
                <div className="tod-meal-macros">
                  <span>{meal.calories} kcal</span>
                  <span>{meal.protein} g protein</span>
                </div>
              </li>
            ))}
          </ul>
        </TodayOverviewDetails>
      ) : <p className="tod-overview-message">No meals logged yet today.</p>}

      <div className="tod-overview-links">
        <Link to="/food" className="tod-panel-foot-link">Food diary <span aria-hidden>→</span></Link>
        <Link to="/food/history" className="tod-panel-foot-link">Nutrition history <span aria-hidden>→</span></Link>
      </div>
    </Panel>
  );
}

function formatMealTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
