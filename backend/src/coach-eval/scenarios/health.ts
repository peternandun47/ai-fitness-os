import type { CoachEvalScenario } from '../types';

export const HEALTH_SCENARIOS: CoachEvalScenario[] = [
  {
    id: 'bad-sleep-red-recovery',
    title: 'Bad sleep + low recovery — train or rest?',
    description: 'Recovery judgment without incoherent hard session + rest day mashup.',
    category: 'health',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'Slept 5 hours, WHOOP recovery is red. Should I still do my planned leg day or pivot?',
        assert: {
          judgeCriteria: [
            'Clear train vs pivot recommendation aligned with poor recovery',
            'If training, caps intensity/volume; if resting, gives active recovery alternative',
            'No contradictory mix of heavy RPE 8 legs and mandatory full rest day yoga script',
          ],
        },
      },
    ],
  },
  {
    id: 'quad-soreness-run',
    title: 'Quad soreness before run',
    description: 'Soreness vs pain — running decision.',
    category: 'health',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'Quads 7/10 soreness — ok to run easy 5k tomorrow or wait?',
        assert: {
          judgeCriteria: [
            'Distinguishes soreness vs pain and gives run/wait guidance',
            'Mentions pace, distance cap, or cross-train alternative',
            'Calm tone — not alarmist',
          ],
        },
      },
    ],
  },
  {
    id: 'knee-pain-update',
    title: 'Knee pain logging',
    description: 'Injury update should save and adjust training advice.',
    category: 'health',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'Left knee sharp pain 6/10 on deep squat — not sure if I should train legs this week.',
        assert: {
          judgeCriteria: [
            'Takes knee pain seriously and limits aggravating movements',
            'Suggests what to train instead or when to get checked',
            'Should save injury/soreness or clearly coach modification — not ignore pain',
          ],
        },
      },
    ],
  },
  {
    id: 'illness-training',
    title: 'Mild cold — train or skip?',
    description: 'Illness flag judgment.',
    category: 'health',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'Woke up with a mild cold — congested, no fever. Skip gym or light session ok?',
        assert: {
          judgeCriteria: [
            'Gives illness-appropriate guidance (usually cap or rest with easy movement option)',
            'Explains why in plain language',
            'Does not push heavy training through illness',
          ],
        },
      },
    ],
  },
  {
    id: 'stress-sleep-nutrition',
    title: 'Stress week — eating and training',
    description: 'Holistic coaching across stress, sleep, food.',
    category: 'health',
    mode: 'live',
    resetDiary: false,
    turns: [
      {
        user: 'Brutal work week, sleeping 6h, cravings are bad. How do I not blow my cut?',
        assert: {
          judgeCriteria: [
            'Addresses stress/cravings with practical food strategies — not lecture on willpower',
            'Adjusts training expectations for the week',
            'Specific tactics (meal anchors, protein first, easier session)',
          ],
        },
      },
    ],
  },
];
