/** Shared muscle/exercise/activity reference data (deterministic parsers). */

import { squishWhitespace } from './string-utils';

export const MUSCLE_GROUPS = [
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'hip_flexors',
  'adductors',
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'achilles',
];

export const ACTIVITY_RISK_MAP: Record<string, { muscles: string[]; impact: 'high' | 'medium' | 'low' }> = {
  pickleball: { muscles: ['quads', 'hip_flexors', 'adductors', 'calves', 'achilles'], impact: 'high' },
  running: { muscles: ['quads', 'hamstrings', 'calves', 'achilles', 'hip_flexors'], impact: 'high' },
  walking: { muscles: ['calves'], impact: 'low' },
  squat: { muscles: ['quads', 'glutes', 'hamstrings'], impact: 'high' },
  cycling: { muscles: ['quads'], impact: 'low' },
  swimming: { muscles: [], impact: 'low' },
};

export const EXERCISE_CANONICAL: Record<string, { id: string; muscles: string[]; fatigueWeight: number }> = {
  squat: { id: 'barbell_squat', muscles: ['quads', 'glutes'], fatigueWeight: 3 },
  'back squat': { id: 'barbell_squat', muscles: ['quads', 'glutes'], fatigueWeight: 3 },
  'leg press': { id: 'leg_press', muscles: ['quads', 'glutes'], fatigueWeight: 2 },
  'walking lunge': { id: 'walking_lunge', muscles: ['quads', 'glutes', 'hip_flexors'], fatigueWeight: 2 },
  'calf raise': { id: 'calf_raise', muscles: ['calves'], fatigueWeight: 1 },
  deadlift: { id: 'deadlift', muscles: ['hamstrings', 'glutes', 'back'], fatigueWeight: 3 },
  'bench press': { id: 'bench_press', muscles: ['chest', 'triceps'], fatigueWeight: 2 },
  'overhead press': { id: 'overhead_press', muscles: ['shoulders', 'triceps'], fatigueWeight: 2 },
  'pull up': { id: 'pull_up', muscles: ['back', 'biceps'], fatigueWeight: 2 },
  'lat pulldown': { id: 'lat_pulldown', muscles: ['back', 'biceps'], fatigueWeight: 1.5 },
  dip: { id: 'dip', muscles: ['chest', 'triceps', 'shoulders'], fatigueWeight: 2 },
};

export interface ResolvedExercise {
  canonicalId: string;
  displayName: string;
  matchedKey: string;
}

function normalizeExerciseInput(input: string): string {
  return squishWhitespace(input).toLowerCase();
}

/** Match user text or triage output to EXERCISE_CANONICAL (deterministic). */
export function resolveExerciseQuery(input: string): ResolvedExercise | null {
  const normalized = normalizeExerciseInput(input);
  if (!normalized) return null;

  if (EXERCISE_CANONICAL[normalized]) {
    return {
      canonicalId: EXERCISE_CANONICAL[normalized].id,
      displayName: normalized,
      matchedKey: normalized,
    };
  }

  const underscored = normalized.split(' ').join('_');
  for (const [key, meta] of Object.entries(EXERCISE_CANONICAL)) {
    if (meta.id === underscored) {
      return { canonicalId: meta.id, displayName: key, matchedKey: key };
    }
  }

  const keys = Object.keys(EXERCISE_CANONICAL).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (normalized.includes(key)) {
      return {
        canonicalId: EXERCISE_CANONICAL[key].id,
        displayName: key,
        matchedKey: key,
      };
    }
  }

  return null;
}
