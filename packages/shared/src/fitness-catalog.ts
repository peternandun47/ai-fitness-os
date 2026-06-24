/** Shared muscle/exercise/activity reference data (deterministic parsers). */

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
