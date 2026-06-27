import type { CoachEvalScenario } from '../types';

export const TRAINING_SCENARIOS: CoachEvalScenario[] = [
  {
    id: 'what-to-train-today',
    title: 'What should I train today?',
    description: 'Training prescription from recovery + schedule — not generic rest day yoga.',
    category: 'training',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'What should I train today? Recovery looks decent and legs are only mildly sore.',
        assert: {
          judgeCriteria: [
            'Prescribes a concrete session (lift type, muscle groups, or cardio) — not only rest',
            'References recovery/load context from the question',
            'Specific enough to execute (e.g. upper push, easy run 30 min)',
          ],
        },
      },
    ],
  },
  {
    id: 'log-back-squat',
    title: 'Log back squat session',
    description: 'Structured workout log from natural language.',
    category: 'training',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'back squat 4x8 @ 100kg, RPE 8. leg press 3x12 @ 140kg. 45 min session.',
        assert: {
          actionsInclude: ['log_workout'],
          judgeCriteria: [
            'Workout is saved or acknowledged with the key sets/loads',
            'Brief coaching on the session quality or progression — not silent log only',
          ],
        },
      },
    ],
  },
  {
    id: 'leg-press-history',
    title: 'Leg press history question',
    description: 'Per-lift history — should use exercise context if available.',
    category: 'training',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'How has my leg press been trending? What should I hit next time?',
        assert: {
          judgeCriteria: [
            'Addresses leg press specifically — cites history if in context, or says what is missing',
            'Suggests next prescription (load/reps) if data exists, or asks one focused question',
            'Does not invent sets not in context',
          ],
        },
      },
    ],
  },
  {
    id: 'volume-too-much',
    title: 'Was yesterday too much volume?',
    description: 'Training load judgment with reasoning.',
    category: 'training',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'I hammered legs yesterday — quads are cooked. Was that too much volume or normal for recomp?',
        assert: {
          judgeCriteria: [
            'Judges volume relative to their phase/goal and recovery',
            'Says what to do today (deload, upper, active recovery) — not only yes/no',
            'Acknowledges soreness without dismissing their concern',
          ],
        },
      },
    ],
  },
  {
    id: 'run-vs-lift-tired',
    title: 'Run tomorrow after heavy legs?',
    description: 'Cardio vs strength scheduling tradeoff.',
    category: 'training',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'I want to run 10k tomorrow but did heavy squats today. Smart or dumb?',
        assert: {
          judgeCriteria: [
            'Clear recommendation with tradeoffs (pace, distance, or swap day)',
            'Considers leg fatigue and injury risk calmly',
            'Actionable — what run to do or when to move it',
          ],
        },
      },
    ],
  },
];
