/** UI muscle buckets for training dashboards (maps granular parser muscles). */

export const MUSCLE_DISPLAY_BUCKETS = [
  'legs',
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'abs',
] as const;

export type MuscleDisplayBucket = (typeof MUSCLE_DISPLAY_BUCKETS)[number];

export const MUSCLE_BUCKET_LABELS: Record<MuscleDisplayBucket, string> = {
  legs: 'Legs',
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  abs: 'Abs',
};

const GRANULAR_TO_BUCKET: Record<string, MuscleDisplayBucket> = {
  quads: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  calves: 'legs',
  hip_flexors: 'legs',
  adductors: 'legs',
  achilles: 'legs',
  chest: 'chest',
  back: 'back',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  core: 'abs',
};

export function muscleToDisplayBucket(muscle: string): MuscleDisplayBucket | null {
  return GRANULAR_TO_BUCKET[muscle.trim().toLowerCase()] ?? null;
}

export function emptyMuscleBucketCounts(): Record<MuscleDisplayBucket, number> {
  return {
    legs: 0,
    chest: 0,
    back: 0,
    shoulders: 0,
    biceps: 0,
    triceps: 0,
    abs: 0,
  };
}
