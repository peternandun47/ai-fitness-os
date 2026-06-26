import { describe, expect, it } from 'vitest';
import { toTimestampString } from '../utils/dates';
import {
  emptyMuscleBucketCounts,
  MUSCLE_DISPLAY_BUCKETS,
  muscleToDisplayBucket,
} from '@ai-fitness-os/shared';
import {
  coerceWhoopLink,
  pickTopWorkingSet,
  strengthSessionDurationMin,
  strengthSessionStartTime,
} from '../services/training-strength-dashboard';

describe('pickTopWorkingSet', () => {
  it('picks heaviest load, not highest volume', () => {
    const top = pickTopWorkingSet([
      { loadKg: 80, reps: 10 },
      { loadKg: 100, reps: 5 },
    ]);
    expect(top).toEqual({ loadKg: 100, reps: 5 });
  });

  it('breaks load ties with higher reps', () => {
    const top = pickTopWorkingSet([
      { loadKg: 100, reps: 5 },
      { loadKg: 100, reps: 8 },
    ]);
    expect(top).toEqual({ loadKg: 100, reps: 8 });
  });

  it('picks highest reps when load is missing', () => {
    const top = pickTopWorkingSet([
      { loadKg: null, reps: 12 },
      { loadKg: null, reps: 20 },
    ]);
    expect(top).toEqual({ loadKg: null, reps: 20 });
  });
});

describe('strength session time', () => {
  it('falls back to WHOOP duration when logged duration is missing', () => {
    expect(strengthSessionDurationMin(null, { durationMin: 52 } as never)).toBe(52);
    expect(strengthSessionDurationMin(0, { durationMin: 48 } as never)).toBe(48);
    expect(strengthSessionDurationMin(45, { durationMin: 52 } as never)).toBe(45);
    expect(strengthSessionDurationMin(null, JSON.stringify({ durationMin: 176 }))).toBe(176);
  });

  it('falls back to Strava duration when WHOOP is missing', () => {
    expect(strengthSessionDurationMin(null, null, { durationMin: 62 } as never)).toBe(62);
    expect(strengthSessionDurationMin(0, null, JSON.stringify({ durationMin: 90 }))).toBe(90);
    expect(strengthSessionDurationMin(0, { durationMin: 48 } as never, { durationMin: 62 } as never)).toBe(48);
  });

  it('resolves whoop-only activity duration for weekly sessions', async () => {
    const { resolveStrengthActivityDuration } = await import('../services/training-strength-dashboard');
    const whoop = [{ type: 'weightlifting', durationMin: 52, startTimeLocal: '17:30' }];
    const duration = resolveStrengthActivityDuration(
      {
        id: 'whoop-0',
        kind: 'strength',
        sources: ['whoop'],
        title: 'Weightlifting',
        detail: 'WHOOP',
        meta: '17:30 · 52 min',
        startTime: '17:30',
        caloriesKcal: null,
      },
      whoop as never,
      []
    );
    expect(duration).toBe(52);
  });

  it('prefers WHOOP start time, then workout started_at', () => {
    expect(strengthSessionStartTime('2026-06-23T17:30:00', { startTimeLocal: '17:25' } as never)).toBe('17:25');
    expect(strengthSessionStartTime('2026-06-23T17:30:00', null)).toBe('17:30');
    expect(strengthSessionStartTime(new Date('2026-06-23T17:30:00Z'), null)).toBe('17:30');
  });

  it('normalizes Date objects from pg', () => {
    expect(toTimestampString(new Date('2026-06-23T17:30:00Z'))).toBe('2026-06-23T17:30:00.000Z');
  });
});

describe('aggregateMuscleBucketsFromExercises', () => {
  it('counts sets from logged exercises per muscle bucket', async () => {
    const { aggregateMuscleBucketsFromExercises } = await import('../services/training-strength-dashboard');
    const buckets = aggregateMuscleBucketsFromExercises([
      { sets: 3, volumeKg: 0, muscleGroups: ['quads', 'glutes'] },
    ]);
    const legs = buckets.find((b) => b.bucket === 'legs');
    expect(legs?.sets).toBe(3);
  });
});

describe('muscle display buckets', () => {
  it('maps granular muscles to UI buckets', () => {
    expect(muscleToDisplayBucket('quads')).toBe('legs');
    expect(muscleToDisplayBucket('hamstrings')).toBe('legs');
    expect(muscleToDisplayBucket('chest')).toBe('chest');
    expect(muscleToDisplayBucket('core')).toBe('abs');
    expect(muscleToDisplayBucket('unknown')).toBeNull();
  });

  it('covers all seven display buckets', () => {
    expect(MUSCLE_DISPLAY_BUCKETS).toHaveLength(7);
    expect(Object.keys(emptyMuscleBucketCounts())).toHaveLength(7);
  });
});
