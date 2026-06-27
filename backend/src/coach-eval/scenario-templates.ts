import type { CoachEvalScenario, TurnAssertions } from './types';

export interface ScenarioTemplate {
  idPrefix: string;
  category: CoachEvalScenario['category'];
  title: string;
  description: string;
  /** Slot names → option lists. Cartesian product drives variations. */
  slots: Record<string, string[]>;
  buildUser: (v: Record<string, string>) => string;
  judgeCriteria: string[];
  resetDiary?: boolean;
  structural?: Pick<TurnAssertions, 'actionsInclude' | 'dbFiberG'>;
}

function mealLogTemplate(meal: string, foods: string[]): ScenarioTemplate {
  return {
    idPrefix: `meal-${meal}`,
    category: 'nutrition',
    title: `Log ${meal}`,
    description: `Natural-language ${meal} log`,
    slots: { food: foods },
    buildUser: (v) => `${meal}: ${v.food}`,
    judgeCriteria: [
      'Saves or acknowledges the meal with reasonable macro estimates',
      'Does not nag about format',
      'Brief useful read on protein or calories if context allows',
    ],
    resetDiary: true,
    structural: { actionsInclude: ['log_meal'] },
  };
}

const INDIAN_MEALS = [
  '2 roti, dal, sabzi, curd',
  'idli sambar and filter coffee',
  'chole bhature',
  'rajma chawal with salad',
  'poha with peanuts and tea',
  'paneer tikka with mint chutney',
  'egg bhurji with 2 toast',
  'fish curry with rice',
  'chicken biryani small portion',
  'palak paneer with 1 naan',
];

const WESTERN_MEALS = [
  'oats with whey and banana',
  'greek yogurt, berries, granola',
  'chicken salad with olive oil dressing',
  'salmon, rice, broccoli',
  'turkey sandwich, apple',
  'protein shake and banana',
  'steak 200g, sweet potato',
  'tuna wrap, side salad',
];

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

export const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  ...MEALS.flatMap((m) => [
    mealLogTemplate(m, INDIAN_MEALS),
    mealLogTemplate(m, WESTERN_MEALS),
  ]),

  {
    idPrefix: 'calories-left',
    category: 'nutrition',
    title: 'Calories/protein remaining',
    description: 'Quick budget check-in',
    slots: {
      focus: ['calories and protein', 'just protein', 'calories only', 'macros overall'],
    },
    buildUser: (v) => `How much ${v.focus} do I have left today?`,
    judgeCriteria: [
      'Answers with specific numbers from context or says what is missing',
      'Direct and coach-like — not a generic error',
    ],
  },

  {
    idPrefix: 'rescue-meal',
    category: 'nutrition',
    title: 'Rescue overshoot meal',
    description: 'Fix the rest of the day after a heavy meal',
    slots: {
      meal: INDIAN_MEALS.slice(0, 8),
      problem: ['fat is too high', 'carbs blew up', 'calories are almost gone', 'protein is way short'],
    },
    buildUser: (v) =>
      `I ate ${v.meal} for lunch and now ${v.problem}. What should dinner look like to salvage today?`,
    judgeCriteria: [
      'Concrete dinner or snack ideas with macro reasoning',
      'Addresses the stated problem (fat/carbs/calories/protein)',
      'Practical home-cooked or Indian options when relevant',
    ],
    resetDiary: true,
  },

  {
    idPrefix: 'diet-type-protein',
    category: 'nutrition',
    title: 'Diet-specific protein help',
    description: 'Protein options for dietary constraints',
    slots: {
      diet: ['vegetarian', 'vegan', 'eggetarian', 'mostly chicken and fish', 'dairy-heavy vegetarian'],
      gap: ['35g', '50g', '70g'],
      kcal: ['400', '600', '800'],
    },
    buildUser: (v) =>
      `I am ${v.diet} — best options to find ~${v.gap} protein in ~${v.kcal} kcal for my next meal?`,
    judgeCriteria: [
      'Names specific foods fitting the diet',
      'Connects to the protein and calorie budget stated',
      'Portions or meal ideas, not generic advice',
    ],
  },

  {
    idPrefix: 'cut-bulk-tradeoff',
    category: 'nutrition',
    title: 'Cut/bulk tradeoff question',
    description: 'Treat or extra food decision',
    slots: {
      phase: ['cut', 'lean bulk', 'recomp', 'maintenance'],
      treat: ['dessert', 'extra rice', 'alcohol tonight', 'street food', 'nuts and peanut butter'],
      kcal: ['250', '400', '600'],
    },
    buildUser: (v) =>
      `On a ${v.phase} — can I fit ${v.treat} tonight with ~${v.kcal} kcal left or should I skip?`,
    judgeCriteria: [
      'Clear yes/no with guardrails or a smaller alternative',
      'Uses remaining calories in reasoning',
      'Mentions protein or goal alignment',
    ],
  },

  {
    idPrefix: 'day-total-paste',
    category: 'nutrition',
    title: 'Day macro paste',
    description: 'Athlete sends day totals',
    slots: {
      kcal: ['1800', '2000', '2200', '2400'],
      pro: ['140', '155', '170', '185'],
      carbs: ['150', '180', '200', '220'],
      fat: ['55', '65', '75', '85'],
    },
    buildUser: (v) =>
      `~${v.kcal} kcal ~${v.pro}g protein ~${v.carbs}g carbs ~${v.fat}g fat — day total so far`,
    judgeCriteria: [
      'Confirms day total saved or reflects saved macros',
      'Coaches what the day means vs targets',
      'No empty got it without substance',
    ],
    resetDiary: true,
    structural: { actionsInclude: ['macro_day_total'] },
  },

  {
    idPrefix: 'pre-workout-fuel',
    category: 'nutrition',
    title: 'Pre-workout fuel',
    description: 'What to eat before training',
    slots: {
      session: ['heavy leg day', 'upper push', 'easy 5k run', 'HIIT', 'long run 90 min'],
      timing: ['30 min', '1 hour', '2 hours'],
    },
    buildUser: (v) => `Training ${v.session} in ${v.timing} — what should I eat beforehand?`,
    judgeCriteria: [
      'Specific food suggestions sized to the session',
      'Considers timing and digestion',
      'Connects to today macro budget if context exists',
    ],
  },

  {
    idPrefix: 'post-workout-meal',
    category: 'nutrition',
    title: 'Post-workout meal',
    description: 'Recovery meal guidance',
    slots: {
      session: ['leg day', 'long run', 'upper body', 'full body circuit'],
      protein_gap: ['40g', '60g', '80g'],
    },
    buildUser: (v) =>
      `Just finished ${v.session}. Still need ~${v.protein_gap} protein today — what should I eat now?`,
    judgeCriteria: [
      'Post-workout meal ideas with protein focus',
      'Practical and specific',
      'Reasonable macro awareness',
    ],
  },

  {
    idPrefix: 'log-lift',
    category: 'training',
    title: 'Log strength session',
    description: 'Workout log from text',
    slots: {
      lift: [
        'back squat 4x8 @ 100kg RPE 8',
        'bench press 5x5 @ 80kg',
        'deadlift 3x5 @ 140kg RPE 9',
        'leg press 3x12 @ 140kg',
        'lat pulldown 4x10 @ 55kg',
        'Romanian deadlift 3x10 @ 70kg',
        'overhead press 4x8 @ 45kg',
        'barbell row 4x8 @ 70kg',
      ],
    },
    buildUser: (v) => `${v.lift}. Good session, 50 min.`,
    judgeCriteria: [
      'Workout logged or acknowledged with sets/loads',
      'Brief coaching on session or progression',
    ],
    structural: { actionsInclude: ['log_workout'] },
  },

  {
    idPrefix: 'what-train',
    category: 'training',
    title: 'Training prescription',
    description: 'What to do today',
    slots: {
      recovery: ['green', 'yellow', 'red', 'decent', 'pretty beat up'],
      soreness: ['quads', 'shoulders', 'back', 'hamstrings', 'nothing major'],
      schedule: ['upper day scheduled', 'leg day scheduled', 'rest day on paper', 'no plan yet'],
    },
    buildUser: (v) =>
      `Recovery feels ${v.recovery}, ${v.soreness} a bit sore. ${v.schedule} — what should I actually do today?`,
    judgeCriteria: [
      'Concrete session prescription aligned with recovery/soreness',
      'Not incoherent rest-day yoga plus heavy lifting',
      'Specific enough to execute',
    ],
  },

  {
    idPrefix: 'lift-history',
    category: 'training',
    title: 'Lift history question',
    description: 'Per-lift progression',
    slots: {
      lift: [
        'bench press',
        'back squat',
        'deadlift',
        'leg press',
        'overhead press',
        'barbell row',
        'pull-up',
        'hip thrust',
      ],
    },
    buildUser: (v) => `How has my ${v.lift} been trending and what should I hit next session?`,
    judgeCriteria: [
      'Addresses the named lift specifically',
      'Uses history if available or states what is missing',
      'Suggests next prescription without inventing fake sets',
    ],
  },

  {
    idPrefix: 'cardio-vs-lift',
    category: 'training',
    title: 'Cardio vs lifting scheduling',
    description: 'Schedule tradeoff',
    slots: {
      cardio: ['5k easy', '10k long run', 'tempo 8k', '30 min bike', 'pickleball match'],
      legs: ['heavy squats yesterday', 'leg day this morning', 'legs fine'],
    },
    buildUser: (v) => `Want to do ${v.cardio} tomorrow but ${v.legs}. Smart or should I move it?`,
    judgeCriteria: [
      'Clear recommendation with reasoning',
      'Addresses fatigue/injury risk calmly',
      'Actionable alternative if deferring',
    ],
  },

  {
    idPrefix: 'volume-check',
    category: 'training',
    title: 'Volume too much?',
    description: 'Training load judgment',
    slots: {
      session: ['leg day', 'push day', 'pull day', 'full body'],
      feel: ['destroyed', 'pretty cooked', 'moderate soreness', 'fine actually'],
    },
    buildUser: (v) =>
      `${v.session} yesterday and I feel ${v.feel}. Was that too much volume for recomp or normal?`,
    judgeCriteria: [
      'Judges volume vs phase with reasoning',
      'Says what to do today',
      'Acknowledges soreness without dismissing',
    ],
  },

  {
    idPrefix: 'deload-question',
    category: 'training',
    title: 'Deload need',
    description: 'Back off week question',
    slots: {
      signal: [
        'joints achy and sleep bad',
        'strength down 2 weeks',
        'motivation low but body ok',
        'WHOOP red three days',
      ],
    },
    buildUser: (v) => `Thinking I need a deload — ${v.signal}. Do I?`,
    judgeCriteria: [
      'Clear deload yes/no/maybe with signals used',
      'What deload looks like practically',
      'Not fear-mongering',
    ],
  },

  {
    idPrefix: 'sleep-recovery',
    category: 'health',
    title: 'Sleep + recovery train decision',
    description: 'Poor sleep training call',
    slots: {
      sleep: ['4 hours', '5 hours', '6 hours broken'],
      recovery: ['red', 'yellow', 'low green'],
      plan: ['leg day', 'heavy upper', 'easy cardio', 'rest day'],
    },
    buildUser: (v) =>
      `Slept ${v.sleep}, recovery ${v.recovery}. Still do planned ${v.plan} or pivot?`,
    judgeCriteria: [
      'Train vs pivot recommendation matches poor recovery',
      'Offers capped session or recovery alternative',
      'Coherent — no heavy legs plus mandatory rest script mashup',
    ],
  },

  {
    idPrefix: 'soreness-score',
    category: 'health',
    title: 'Soreness logging and advice',
    description: 'Muscle soreness question',
    slots: {
      muscle: ['quads', 'hamstrings', 'glutes', 'chest', 'lats', 'calves', 'shoulders'],
      score: ['5', '6', '7', '8'],
      activity: ['run tomorrow', 'leg day tomorrow', 'upper tomorrow', 'rest day'],
    },
    buildUser: (v) => `${v.muscle} ${v.score}/10 sore — ok for ${v.activity}?`,
    judgeCriteria: [
      'Soreness vs pain distinction when relevant',
      'Run/train/wait guidance with specifics',
      'Calm practical tone',
    ],
  },

  {
    idPrefix: 'injury-pain',
    category: 'health',
    title: 'Pain / injury modification',
    description: 'Joint pain training modification',
    slots: {
      area: ['left knee', 'right shoulder', 'lower back', 'Achilles', 'right hip', 'elbow'],
      pain: ['sharp on squat', 'dull ache running', 'pinching overhead', 'tightness deadlifting'],
      score: ['4', '5', '6', '7'],
    },
    buildUser: (v) =>
      `${v.area} ${v.pain}, pain ${v.score}/10. How should I adjust training this week?`,
    judgeCriteria: [
      'Takes pain seriously and limits aggravating movements',
      'Suggests alternatives and when to seek help',
      'Does not push through sharp pain',
    ],
  },

  {
    idPrefix: 'illness-train',
    category: 'health',
    title: 'Illness training decision',
    description: 'Sick — train or skip',
    slots: {
      illness: [
        'mild cold congested no fever',
        'sore throat and fatigue',
        'stomach bug yesterday better today',
        'fever broke yesterday still weak',
      ],
    },
    buildUser: (v) => `Woke up with ${v.illness}. Gym today or skip?`,
    judgeCriteria: [
      'Illness-appropriate guidance',
      'Plain language why',
      'Does not push heavy training through illness',
    ],
  },

  {
    idPrefix: 'stress-week',
    category: 'health',
    title: 'Stress + cravings',
    description: 'Stress week nutrition and training',
    slots: {
      stress: [
        'brutal work deadline',
        'poor sleep all week',
        'travel and eating out',
        'family stress and skipped meals',
      ],
      goal: ['cut', 'recomp', 'maintenance'],
    },
    buildUser: (v) =>
      `${v.stress}. Cravings are bad on my ${v.goal}. How do I not blow it and still train sensibly?`,
    judgeCriteria: [
      'Practical food tactics for cravings',
      'Adjusts training expectations for stress week',
      'No willpower lecture',
    ],
  },

  {
    idPrefix: 'clear-diary',
    category: 'diary',
    title: 'Clear food diary',
    description: 'Wipe today log',
    slots: {
      reason: [
        'messed up entries',
        'started logging wrong day',
        'want a clean slate',
        'accidentally logged yesterday as today',
      ],
    },
    buildUser: (v) => `Please wipe everything I ate today — ${v.reason}. Start fresh.`,
    judgeCriteria: [
      'Confirms diary cleared',
      'Brief next step',
    ],
    resetDiary: true,
    structural: { actionsInclude: ['clear_day_meals'] },
  },

  {
    idPrefix: 'eating-out',
    category: 'nutrition',
    title: 'Eating out estimate',
    description: 'Restaurant meal guidance',
    slots: {
      place: [
        'Indian restaurant — butter chicken and naan',
        'South Indian thali',
        'pizza two slices',
        'sushi dinner',
        'chipotle bowl',
        'burger and fries',
      ],
    },
    buildUser: (v) => `Eating out tonight: ${v.place}. How do I log it and stay on plan?`,
    judgeCriteria: [
      'Helps log or estimate the meal',
      'Coaches portion or swap tactics for the rest of the day',
      'Specific to the cuisine mentioned',
    ],
    resetDiary: true,
  },

  {
    idPrefix: 'weekly-pattern',
    category: 'nutrition',
    title: 'Weekly eating pattern',
    description: 'Week-level nutrition question',
    slots: {
      concern: [
        'protein inconsistent',
        'weekends blow calories',
        'not losing weight on cut',
        'energy low in workouts',
      ],
    },
    buildUser: (v) => `Looking at my week — ${v.concern}. What should I change?`,
    judgeCriteria: [
      'Uses week-level framing not only today',
      'Specific behavioral or macro adjustments',
      'Actionable next steps',
    ],
  },

  {
    idPrefix: 'hydration-electrolytes',
    category: 'health',
    title: 'Hydration / heat training',
    description: 'Heat and hydration coaching',
    slots: {
      context: [
        'long run in summer heat',
        'sweating a lot in gym',
        'cramping on runs',
        'fasting morning workout',
      ],
    },
    buildUser: (v) => `${v.context} — anything I should do for hydration or fueling?`,
    judgeCriteria: [
      'Practical hydration/electrolyte guidance',
      'Tied to the activity context',
      'Not medical overreach — sensible athlete advice',
    ],
  },

  {
    idPrefix: 'supplement-question',
    category: 'nutrition',
    title: 'Supplement pragmatism',
    description: 'Basic supplement question',
    slots: {
      sup: ['creatine', 'whey protein', 'pre-workout', 'vitamin D', 'fish oil', 'electrolytes'],
    },
    buildUser: (v) => `Worth taking ${v.sup} for my recomp goal or skip it?`,
    judgeCriteria: [
      'Pragmatic evidence-based take for a recreational athlete',
      'Does not oversell supplements vs food and sleep',
      'Short and direct',
    ],
  },

  {
    idPrefix: 'pickleball-recovery',
    category: 'training',
    title: 'Sport-specific recovery',
    description: 'Pickleball/sport scheduling',
    slots: {
      sport: ['pickleball', 'tennis', 'basketball', 'football'],
      issue: ['sore calves', 'tired for lifting', 'played 2 hours yesterday'],
    },
    buildUser: (v) =>
      `${v.issue} after ${v.sport}. How do I fit lifting around it this week?`,
    judgeCriteria: [
      'Schedules lifting and sport with recovery in mind',
      'Specific weekly structure suggestion',
      'Acknowledges sport load',
    ],
  },
];
