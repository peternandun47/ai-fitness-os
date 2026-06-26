import { describe, expect, it } from 'vitest';
import {
  formatParsedWorkoutSessionForCoach,
  formatTurnActionsBlock,
  inferAutoContextSlices,
  mergeContextSlices,
} from '../services/chat-coach-context';
import type { ParsedWorkoutSession } from '../services/workout-parser';

describe('inferAutoContextSlices', () => {
  it('adds nutrition and training slices for combined questions', () => {
    const slices = inferAutoContextSlices(
      'I had chicken for lunch, should I train legs tonight?',
      'both'
    );
    expect(slices).toContain('nutrition_week');
    expect(slices).toContain('training_history');
    expect(slices).toContain('lift_progression');
  });

  it('skips auto slices for actions-only plan', () => {
    expect(inferAutoContextSlices('squat 5x5', 'actions')).toEqual([]);
  });
});

describe('mergeContextSlices', () => {
  it('dedupes and caps at five', () => {
    expect(
      mergeContextSlices(
        ['running', 'nutrition_week'],
        ['nutrition_week', 'lift_progression', 'exercise_history', 'training_day', 'training_history']
      )
    ).toHaveLength(5);
  });
});

describe('formatTurnActionsBlock', () => {
  it('includes exact workout sets from this turn', () => {
    const session: ParsedWorkoutSession = {
      exercises: [
        {
          name: 'Bodyweight squat',
          canonicalId: 'bodyweight_squat',
          muscleGroups: ['quads'],
          fatigueWeight: 1.5,
          sets: [{ reps: 48, loadKg: undefined, isWarmup: false, isFailure: false, isDropSet: false }],
        },
      ],
      workoutType: 'lift',
      tags: [],
      totalVolumeKg: 0,
      fatigueScore: 3,
      muscleGroups: { quads: 3 },
      rpeSessionAvg: null,
      needsClarification: [],
      durationMin: null,
      rawSummary: null,
    };

    const block = formatTurnActionsBlock(
      { actions: ['log_workout'], loggedWorkoutSession: session },
      ['Logged workout.']
    );

    expect(block).toContain('## This turn');
    expect(block).toContain('bodyweight_squat');
    expect(block).toContain('48');
  });
});

describe('formatParsedWorkoutSessionForCoach', () => {
  it('formats load and reps per set', () => {
    const text = formatParsedWorkoutSessionForCoach({
      exercises: [
        {
          name: 'Back squat',
          canonicalId: 'back_squat',
          muscleGroups: ['quads'],
          fatigueWeight: 3,
          sets: [{ reps: 5, loadKg: 100, rpe: 8, isWarmup: false, isFailure: false, isDropSet: false }],
        },
      ],
      workoutType: 'lift',
      tags: [],
      totalVolumeKg: 500,
      fatigueScore: 6,
      muscleGroups: {},
      rpeSessionAvg: 8,
      needsClarification: [],
      durationMin: null,
      rawSummary: null,
    });
    expect(text).toContain('100 kg × 5');
    expect(text).toContain('@ RPE 8');
  });
});
