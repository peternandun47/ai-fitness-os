import type { CoachEvalScenario } from '../types';

export const NUTRITION_SCENARIOS: CoachEvalScenario[] = [
  {
    id: 'calories-left-checkin',
    title: 'Calories and protein left today',
    description: 'Quick nutrition check-in — should cite their numbers and give a crisp read.',
    category: 'nutrition',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'How many calories and protein do I have left today?',
        assert: {
          judgeCriteria: [
            'Answers calories and protein remaining (or eaten vs target) using specific numbers',
            'Does not refuse or ask for a full food log when context should have today snapshot',
            'Sounds like a coach check-in, not a dashboard error message',
          ],
        },
      },
    ],
  },
  {
    id: 'rescue-high-fat-lunch',
    title: 'Rescue a high-fat Indian lunch',
    description: 'Athlete blew fat budget at lunch — wants concrete dinner fix.',
    category: 'nutrition',
    mode: 'live',
    resetDiary: true,
    turns: [
      {
        user: 'lunch: 2 paratha, paneer butter masala, small raita — already at 85g fat today, what should I eat for dinner to stay on track?',
        assert: {
          actionsInclude: ['log_meal'],
          judgeCriteria: [
            'Logs or acknowledges the lunch and coaches dinner with concrete lean options',
            'Addresses the fat overshoot and protein/calorie tradeoff — not vague eat clean',
            'Indian/home-cooked context — portions or cooking fat as levers',
          ],
        },
      },
    ],
  },
  {
    id: 'vegetarian-protein',
    title: 'Vegetarian protein options',
    description: 'Diet preference question with actionable protein ideas.',
    category: 'nutrition',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'I am vegetarian — what are my best protein options for the next meal if I have ~600 kcal and 40g protein to find?',
        assert: {
          judgeCriteria: [
            'Names specific vegetarian protein foods (dal, paneer, curd, soy, etc.)',
            'Connects to the stated kcal/protein budget',
            'Practical portions or meal ideas, not a generic protein is important lecture',
          ],
        },
      },
    ],
  },
  {
    id: 'cut-phase-dessert',
    title: 'Cut phase — room for dessert?',
    description: 'Tradeoff coaching on a small treat within macros.',
    category: 'nutrition',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'I am on a cut — can I fit a small dessert tonight or should I skip it? I have about 400 kcal left.',
        assert: {
          judgeCriteria: [
            'Gives a clear recommendation (yes with guardrails, or skip with reason)',
            'Uses their remaining calories in the reasoning',
            'Mentions protein priority or fat/carb tradeoff where relevant',
          ],
        },
      },
    ],
  },
  {
    id: 'day-macro-paste',
    title: 'Day macro estimate paste',
    description: 'Athlete pastes full day ranges — should save and coach the day.',
    category: 'nutrition',
    mode: 'live',
    resetDiary: true,
    turns: [
      {
        user: '~2000 kcal ~155g protein ~180g carbs ~65g fat — day total so far',
        assert: {
          actionsInclude: ['macro_day_total'],
          judgeCriteria: [
            'Confirms the day total was saved or reflects saved macros',
            'Coaches what the day means vs targets (not just echoes numbers)',
            'No please clarify when ranges are clear enough to use midpoints',
          ],
        },
      },
    ],
  },
];
