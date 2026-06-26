import { describe, expect, it } from 'vitest';
import {
  findIsoDateInText,
  formatTrainingDayForChat,
  pickTrainingDateForChat,
} from '../services/training-day-chat';
import type { TrainingDayResponse } from '../services/training-dashboard';

describe('pickTrainingDateForChat', () => {
  const anchor = '2026-06-24'; // Wednesday

  it('prefers triage ISO date', () => {
    expect(
      pickTrainingDateForChat({
        triageDate: '2026-06-20',
        anchorDate: anchor,
        userMessage: 'yesterday',
      })
    ).toBe('2026-06-20');
  });

  it('resolves yesterday and last friday without regex', () => {
    expect(pickTrainingDateForChat({ anchorDate: anchor, userMessage: 'what did I do yesterday' })).toBe(
      '2026-06-23'
    );
    expect(
      pickTrainingDateForChat({ anchorDate: anchor, userMessage: 'exercises last friday' })
    ).toBe('2026-06-19');
  });

  it('finds ISO date in message', () => {
    expect(findIsoDateInText('workout on 2026-06-10 please')).toBe('2026-06-10');
  });
});

describe('formatTrainingDayForChat', () => {
  it('lists every set exactly', () => {
    const day: TrainingDayResponse = {
      date: '2026-06-20',
      dayType: 'leg',
      load: { strain: 12, recovery: 70, activeCalories: null, sleepHours: null, hrvMs: null, restingHr: null },
      summary: {
        activityCount: 1,
        strengthSessions: 1,
        totalVolumeKg: 6160,
        avgFatigue: 6,
        cardioMinutes: 0,
        cardioDistanceKm: 0,
        runWalkSessions: 0,
      },
      activities: [
        {
          id: 'logged-0',
          kind: 'strength',
          sources: ['logged'],
          title: 'legs',
          detail: 'legs session',
          meta: '6160 kg vol',
          startTime: '10:00',
          caloriesKcal: null,
          workout: {
            id: 'w1',
            type: 'legs',
            startedAt: '2026-06-20T10:00:00Z',
            durationMin: 60,
            volumeKg: 6160,
            fatigue: 6,
            rpeAvg: 8,
            tags: [],
            notes: null,
            rawText: null,
            muscleGroups: { quads: 8 },
            exercises: [
              {
                name: 'leg press',
                canonicalId: 'leg_press',
                muscleGroups: ['quads'],
                sets: [
                  { setNumber: 1, reps: 12, loadKg: 200, rpe: 8, isWarmup: false, isFailure: false },
                  { setNumber: 2, reps: 11, loadKg: 200, rpe: 8, isWarmup: false, isFailure: false },
                ],
              },
            ],
          },
        },
      ],
    };

    const text = formatTrainingDayForChat(day);
    expect(text).toContain('2026-06-20');
    expect(text).toContain('leg press');
    expect(text).toContain('set 1: 200 kg × 12 @ RPE 8');
    expect(text).toContain('set 2: 200 kg × 11 @ RPE 8');
    expect(text).toContain('2 kg or 2 reps');
  });
});
