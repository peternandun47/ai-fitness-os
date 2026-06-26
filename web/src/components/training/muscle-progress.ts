import type { MuscleBucketStats, TrainingWeekBucket, TrainingWeekDayExercise } from '../../lib/api';

export const MUSCLE_BUCKET_ORDER = ['legs', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'abs'] as const;

export const MUSCLE_COLORS: Record<string, string> = {
  legs: '#3b82f6',
  chest: '#6366f1',
  back: '#0ea5e9',
  shoulders: '#8b5cf6',
  biceps: '#22d3ee',
  triceps: '#60a5fa',
  abs: '#38bdf8',
};

export const MUSCLE_BUCKET_LABELS: Record<string, string> = {
  legs: 'Legs',
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  abs: 'Abs',
};

const GRANULAR_TO_BUCKET: Record<string, string> = {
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

export function muscleToDisplayBucket(muscle: string): string | null {
  return GRANULAR_TO_BUCKET[muscle.trim().toLowerCase()] ?? null;
}

export interface WeekExerciseStats {
  sets: number;
  volumeKg: number;
  topLoadKg: number | null;
  topReps: number | null;
}

export interface ExerciseProgressRow {
  key: string;
  name: string;
  canonicalId: string | null;
  muscleBuckets: string[];
  byWeek: Map<string, WeekExerciseStats>;
  totalSets: number;
}

function weekHasLiftData(week: TrainingWeekBucket): boolean {
  return (
    (week.dayExercises?.some((e) => e.sets > 0) ?? false) ||
    (week.muscleBuckets?.some((m) => m.sets > 0) ?? false)
  );
}

function mergeTopSet(
  a: { loadKg: number | null; reps: number | null },
  b: { loadKg: number | null; reps: number | null }
): { loadKg: number | null; reps: number | null } {
  const loadA = a.loadKg ?? 0;
  const loadB = b.loadKg ?? 0;
  const repsA = a.reps ?? 0;
  const repsB = b.reps ?? 0;
  if (loadB > loadA || (loadB === loadA && repsB > repsA)) return b;
  return a;
}

function mergeExerciseStats(prev: WeekExerciseStats, ex: TrainingWeekDayExercise): WeekExerciseStats {
  const top = mergeTopSet(
    { loadKg: prev.topLoadKg, reps: prev.topReps },
    { loadKg: ex.topLoadKg, reps: ex.topReps }
  );
  return {
    sets: prev.sets + ex.sets,
    volumeKg: prev.volumeKg + ex.volumeKg,
    topLoadKg: top.loadKg,
    topReps: top.reps,
  };
}

/** Weeks that actually have logged lift data (no empty columns). */
export function weeksWithLiftData(weeks: TrainingWeekBucket[]): TrainingWeekBucket[] {
  return weeks.filter(weekHasLiftData);
}

export function canCompareWeekOverWeek(weeks: TrainingWeekBucket[]): boolean {
  return weeksWithLiftData(weeks).length >= 2;
}

export function pickDisplayWeeks(weeks: TrainingWeekBucket[], max = 8): TrainingWeekBucket[] {
  const active = weeksWithLiftData(weeks);
  if (active.length === 0) {
    if (weeks.length === 0) return [];
    return weeks.slice(-max);
  }
  return active.slice(-max);
}

export function muscleSetsForWeek(week: TrainingWeekBucket, bucket: string): MuscleBucketStats | undefined {
  return week.muscleBuckets?.find((m) => m.bucket === bucket);
}

function bucketsForExercise(ex: TrainingWeekDayExercise): string[] {
  const buckets = new Set<string>();
  for (const muscle of ex.muscleGroups ?? []) {
    const bucket = muscleToDisplayBucket(muscle);
    if (bucket) buckets.add(bucket);
  }
  return [...buckets];
}

export function buildExerciseProgressRows(weeks: TrainingWeekBucket[]): ExerciseProgressRow[] {
  const map = new Map<string, ExerciseProgressRow & { _buckets: Set<string> }>();

  for (const week of weeks) {
    for (const ex of week.dayExercises ?? []) {
      if (ex.sets <= 0 && ex.volumeKg <= 0) continue;
      const key = ex.canonicalId ?? ex.name.trim().toLowerCase();
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          name: ex.name,
          canonicalId: ex.canonicalId,
          muscleBuckets: [],
          byWeek: new Map(),
          totalSets: 0,
          _buckets: new Set(),
        };
        map.set(key, row);
      }
      for (const b of bucketsForExercise(ex)) row._buckets.add(b);
      const prev = row.byWeek.get(week.weekStart) ?? {
        sets: 0,
        volumeKg: 0,
        topLoadKg: null,
        topReps: null,
      };
      row.byWeek.set(week.weekStart, mergeExerciseStats(prev, ex));
      row.totalSets += ex.sets;
    }
  }

  return [...map.values()]
    .map(({ _buckets, ...row }) => ({
      ...row,
      muscleBuckets: [..._buckets].sort(
        (a, b) => MUSCLE_BUCKET_ORDER.indexOf(a as never) - MUSCLE_BUCKET_ORDER.indexOf(b as never)
      ),
    }))
    .sort((a, b) => b.totalSets - a.totalSets || a.name.localeCompare(b.name));
}

export function exercisesForMuscleBucket(rows: ExerciseProgressRow[], bucket: string): ExerciseProgressRow[] {
  return rows
    .filter((r) => r.muscleBuckets.includes(bucket))
    .sort((a, b) => b.totalSets - a.totalSets || a.name.localeCompare(b.name));
}

export function muscleGroupHasData(
  bucket: string,
  weeks: TrainingWeekBucket[],
  exerciseRows: ExerciseProgressRow[]
): boolean {
  if (exerciseRows.some((r) => r.muscleBuckets.includes(bucket))) return true;
  return weeks.some((w) => (muscleSetsForWeek(w, bucket)?.sets ?? 0) > 0);
}

export function activeMuscleBuckets(
  weeks: TrainingWeekBucket[],
  exerciseRows: ExerciseProgressRow[]
): string[] {
  return MUSCLE_BUCKET_ORDER.filter((bucket) => muscleGroupHasData(bucket, weeks, exerciseRows));
}

export function formatTopSet(loadKg: number | null, reps: number | null): string {
  if (loadKg != null && loadKg > 0 && reps != null) return `${loadKg}×${reps}`;
  if (reps != null) return `${reps} reps`;
  if (loadKg != null && loadKg > 0) return `${loadKg} kg`;
  return '—';
}

/** Primary line for a week cell: sets count; secondary is top-set load/reps. */
export function formatWeekLiftCell(stats: WeekExerciseStats | undefined): {
  setsLine: string;
  weightLine: string | null;
  volumeLine: string | null;
} {
  if (!stats || stats.sets <= 0) {
    return { setsLine: '—', weightLine: null, volumeLine: null };
  }
  const top = formatTopSet(stats.topLoadKg, stats.topReps);
  return {
    setsLine: String(stats.sets),
    weightLine: top !== '—' ? top : null,
    volumeLine: stats.volumeKg > 0 ? `${stats.volumeKg.toLocaleString()} kg vol` : null,
  };
}

/** Week-over-week set change; null when prior week had no sets (avoids fake +N on first logged week). */
export function setsDelta(values: number[]): number | null {
  if (values.length < 2) return null;
  const cur = values[values.length - 1];
  const prev = values[values.length - 2];
  if (prev <= 0) return null;
  if (cur === 0 && prev === 0) return null;
  return cur - prev;
}

export function progressionInsight(activeWeeks: number): string | null {
  if (activeWeeks === 0) return null;
  if (activeWeeks === 1) {
    return 'You have one week of logged lifts. Keep logging for 2–3 weeks to see meaningful week-over-week trends.';
  }
  return null;
}
