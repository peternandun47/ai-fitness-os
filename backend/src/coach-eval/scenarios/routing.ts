import type { CoachEvalScenario } from '../types';

/** Offline-only routing smoke tests — no regex on coach text. */
export const ROUTING_SCENARIOS: CoachEvalScenario[] = [
  {
    id: 'correction-intent-offline',
    title: 'Correction intent detection (no API)',
    description: 'Follow-up routing signals.',
    category: 'routing',
    mode: 'offline',
    turns: [
      {
        user: 'still not updated',
        history: [
          { id: '1', role: 'user', content: '~22g fiber today', createdAt: '' },
          { id: '2', role: 'assistant', content: 'Logged your day...', createdAt: '' },
          {
            id: '3',
            role: 'user',
            content: 'i think i logged 22 gm fiber but i see 13.8 gm in table',
            createdAt: '',
          },
        ],
        assert: {
          judgeCriteria: [],
          correctionIntent: 'fiber',
          triagePlan: 'both',
        },
      },
      {
        user: 'what should I train today?',
        history: [],
        assert: {
          judgeCriteria: [],
          correctionIntent: null,
        },
      },
    ],
  },
];
