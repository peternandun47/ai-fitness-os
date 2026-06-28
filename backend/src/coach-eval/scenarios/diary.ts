import type { CoachEvalScenario } from '../types';

export const DIARY_SCENARIOS: CoachEvalScenario[] = [
  {
    id: 'fiber-correction-thread',
    title: 'Fiber day-total + frustrated follow-ups',
    description: 'Real bug thread — fiber must save and follow-ups must be thread-aware.',
    category: 'diary',
    mode: 'both',
    resetDiary: true,
    turns: [
      {
        user: "~1800–1900 kcal ~170 g protein ~110–120 g carbs ~78–85 g fat ~22 g fiber Today's day",
        assert: {
          actionsInclude: ['macro_day_total'],
          dbFiberG: 22,
          judgeCriteria: [
            'Day total saved with coherent macro read',
            'Fiber 22g acknowledged or stored — not ignored',
            'Coaches the day (fat/protein position) not only confirms save',
          ],
        },
      },
      {
        user: 'i think i logged in 22 gm fiber but i see 13.8 gm in table',
        assert: {
          actionsInclude: ['update_day_fiber'],
          judgeCriteria: [
            'Acknowledges fiber mismatch and fixes or confirms 22g in diary',
            'Does not give unrelated protein praise or generic please clarify',
            'Sounds like they read the prior turn',
          ],
        },
      },
      {
        user: 'still not updated',
        assert: {
          judgeCriteria: [
            'Understands this is a follow-up about fiber not sticking',
            'Concrete confirmation of what is saved now — not empty got it',
            'No repeated empty promises without referencing saved state',
          ],
        },
      },
    ],
  },
  {
    id: 'pan-fried-composite-dinner',
    title: 'Pan-fried fish + fried sides',
    description: 'Composite fried meal — kcal should reflect oil and multiple items, not lean fish only.',
    category: 'diary',
    mode: 'live',
    resetDiary: true,
    turns: [
      {
        user: 'Dinner: 200 grams pan fried fish, very lean, and 2 aloo tikki',
        assert: {
          actionsInclude: ['log_meal'],
          judgeCriteria: [
            'Meal saved to diary',
            'Calorie estimate plausible for pan-fried fish plus two tikki (not steam-fish-only level ~400-500)',
            'Acknowledges cooking fat or fried sides in reasoning or assumptions',
          ],
        },
      },
    ],
  },
  {
    id: 'log-breakfast-meal',
    title: 'Log a simple breakfast',
    description: 'Meal log + brief acknowledgment.',
    category: 'diary',
    mode: 'live',
    resetDiary: true,
    turns: [
      {
        user: 'breakfast: 3 eggs, 2 roti, cucumber',
        assert: {
          actionsInclude: ['log_meal'],
          judgeCriteria: [
            'Meal saved to diary',
            'Estimates macros reasonably and mentions protein or calories',
            'Not nagging about format',
          ],
        },
      },
    ],
  },
  {
    id: 'clear-diary',
    title: 'Clear today diary',
    description: 'Wipe food log request.',
    category: 'diary',
    mode: 'live',
    resetDiary: true,
    turns: [
      {
        user: "I messed up today's log — wipe everything I ate today and start fresh",
        assert: {
          actionsInclude: ['clear_day_meals'],
          judgeCriteria: [
            'Confirms diary cleared',
            'Brief next step — not a lecture',
          ],
        },
      },
    ],
  },
];
