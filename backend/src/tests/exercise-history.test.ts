import { describe, expect, it } from 'vitest';
import { resolveExerciseQuery } from '@ai-fitness-os/shared';
import {
  estimate1Rm,
  extractExerciseQueryFromMessage,
  formatExerciseHistoryForChat,
  pickExerciseQueryForChat,
  summarizeExerciseProgression,
  suggestNextPrescription,
  type ExerciseHistoryResult,
  type ExerciseSessionRecord,
  type ExerciseSetRecord,
} from '../services/exercise-history';

function set(
  loadKg: number,
  reps: number,
  opts?: Partial<ExerciseSetRecord>
): ExerciseSetRecord {
  return {
    setNumber: 1,
    loadKg,
    reps,
    rpe: opts?.rpe ?? null,
    isWarmup: opts?.isWarmup ?? false,
    isFailure: opts?.isFailure ?? false,
    isDropSet: opts?.isDropSet ?? false,
    ...opts,
  };
}

function session(
  date: string,
  workingSets: ExerciseSetRecord[],
  workoutType = 'legs'
): ExerciseSessionRecord {
  const workingVolumeKg = Math.round(
    workingSets.reduce((sum, s) => sum + (s.loadKg ?? 0) * (s.reps ?? 0), 0)
  );
  const top = workingSets.reduce<{ loadKg: number; reps: number; rpe: number | null } | null>(
    (best, s) => {
      const load = s.loadKg ?? 0;
      const reps = s.reps ?? 0;
      if (load <= 0 || reps <= 0) return best;
      const score = load * reps;
      if (!best || score > best.loadKg * best.reps) {
        return { loadKg: load, reps, rpe: s.rpe };
      }
      return best;
    },
    null
  );
  return {
    date,
    workoutId: `w-${date}`,
    workoutType,
    exerciseName: 'leg press',
    canonicalId: 'leg_press',
    sets: workingSets,
    workingSets,
    topWorkingSet: top,
    workingVolumeKg,
  };
}

describe('resolveExerciseQuery', () => {
  it('matches catalog keys and ids', () => {
    expect(resolveExerciseQuery('leg press')).toEqual({
      canonicalId: 'leg_press',
      displayName: 'leg press',
      matchedKey: 'leg press',
    });
    expect(resolveExerciseQuery('Leg Press')).toEqual({
      canonicalId: 'leg_press',
      displayName: 'leg press',
      matchedKey: 'leg press',
    });
    expect(resolveExerciseQuery('leg_press')).toEqual({
      canonicalId: 'leg_press',
      displayName: 'leg press',
      matchedKey: 'leg press',
    });
  });

  it('matches exercise name inside a sentence', () => {
    const r = resolveExerciseQuery('how was my last leg press session');
    expect(r?.canonicalId).toBe('leg_press');
  });

  it('returns null for unknown exercises', () => {
    expect(resolveExerciseQuery('pec deck fly')).toBeNull();
  });
});

describe('extractExerciseQueryFromMessage', () => {
  it('pulls longest catalog match from message', () => {
    expect(extractExerciseQueryFromMessage('progress on my bench press?')).toBe('bench press');
    expect(extractExerciseQueryFromMessage('random cardio day')).toBeNull();
  });
});

describe('pickExerciseQueryForChat', () => {
  it('prefers triage query over catalog scan', () => {
    expect(
      pickExerciseQueryForChat({
        triageQuery: 'hack squat machine',
        userMessage: 'how was my leg press',
      })
    ).toBe('hack squat machine');
  });

  it('falls back to catalog scan when triage query missing', () => {
    expect(
      pickExerciseQueryForChat({
        userMessage: 'how was my last leg press session',
      })
    ).toBe('leg press');
  });

  it('returns null when no lift identified', () => {
    expect(pickExerciseQueryForChat({ userMessage: 'what should I eat tonight' })).toBeNull();
  });
});

describe('estimate1Rm', () => {
  it('uses Epley formula', () => {
    expect(estimate1Rm(100, 10)).toBe(133.3);
  });
});

describe('summarizeExerciseProgression', () => {
  it('detects upward top-set trend', () => {
    const sessions = [
      session('2026-06-10', [set(200, 12, { rpe: 8 })]),
      session('2026-05-28', [set(195, 12)]),
    ];
    const summary = summarizeExerciseProgression(sessions);
    expect(summary.topSetTrend).toBe('up');
    expect(summary.lastSession?.topWorkingSet).toEqual({ loadKg: 200, reps: 12, rpe: 8 });
    expect(summary.volumeTrendPct).toBeGreaterThan(0);
  });

  it('returns insufficient_data with one session', () => {
    const summary = summarizeExerciseProgression([session('2026-06-10', [set(100, 8)])]);
    expect(summary.topSetTrend).toBe('insufficient_data');
    expect(summary.previousSession).toBeNull();
  });
});

describe('suggestNextPrescription', () => {
  it('suggests add load after hitting top of rep range at RPE 8', () => {
    const sessions = [session('2026-06-10', [set(200, 12, { rpe: 8 })])];
    const summary = summarizeExerciseProgression(sessions);
    const rx = suggestNextPrescription(summary);
    expect(rx.strategy).toBe('add_load');
    expect(rx.targetLoadKg).toBe(202.5);
  });

  it('suggests add reps when set was hard', () => {
    const sessions = [session('2026-06-10', [set(200, 10, { rpe: 9 })])];
    const summary = summarizeExerciseProgression(sessions);
    const rx = suggestNextPrescription(summary);
    expect(rx.strategy).toBe('add_reps');
    expect(rx.targetLoadKg).toBe(200);
  });

  it('suggests deload after two consecutive e1RM drops', () => {
    const sessions = [
      session('2026-06-10', [set(100, 6)]),
      session('2026-06-03', [set(100, 8)]),
      session('2026-05-27', [set(100, 10)]),
    ];
    const summary = summarizeExerciseProgression(sessions);
    const rx = suggestNextPrescription(summary);
    expect(rx.strategy).toBe('deload');
    expect(rx.targetLoadKg).toBe(90);
  });

  it('returns first_session when no working sets', () => {
    const summary = summarizeExerciseProgression([]);
    const rx = suggestNextPrescription(summary);
    expect(rx.strategy).toBe('first_session');
  });
});

describe('formatExerciseHistoryForChat', () => {
  it('includes dates, sets, trends, and coach guidance without rule-based prescription', () => {
    const sessions = [
      session('2026-06-10', [set(200, 12, { rpe: 8 }), set(200, 11, { rpe: 8 })]),
      session('2026-05-28', [set(195, 12)]),
    ];
    const history: ExerciseHistoryResult = {
      query: 'leg press',
      canonicalId: 'leg_press',
      displayName: 'leg press',
      matchedBy: 'catalog',
      sessions,
    };
    const summary = summarizeExerciseProgression(sessions);
    const text = formatExerciseHistoryForChat(history, summary);

    expect(text).toContain('leg press');
    expect(text).toContain('2026-06-10');
    expect(text).toContain('200 kg × 12');
    expect(text).toContain('Trend: top set up');
    expect(text).toContain('Coach: prescribe today');
    expect(text).not.toContain('Suggested today:');
  });
});
