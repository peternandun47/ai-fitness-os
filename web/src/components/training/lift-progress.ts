import type { ExerciseSessionRecord } from '../../lib/api';

export type LiftHorizonWeeks = 4 | 8 | 12 | 24;

export const LIFT_HORIZON_OPTIONS: { weeks: LiftHorizonWeeks; label: string }[] = [
  { weeks: 4, label: '4 wk' },
  { weeks: 8, label: '8 wk' },
  { weeks: 12, label: '12 wk' },
  { weeks: 24, label: '24 wk' },
];

export interface LiftSessionPoint {
  date: string;
  topLoadKg: number | null;
  topReps: number | null;
  chartValue: number;
  chartUnit: 'kg' | 'reps' | 'vol';
  volumeKg: number;
  setCount: number;
}

export function estimate1Rm(loadKg: number, reps: number): number | null {
  if (loadKg <= 0 || reps <= 0) return null;
  return Math.round(loadKg * (1 + reps / 30) * 10) / 10;
}

function chartMetric(session: ExerciseSessionRecord): {
  value: number;
  unit: LiftSessionPoint['chartUnit'];
} {
  const top = session.topWorkingSet;
  if (top && top.loadKg > 0) {
    const e1rm = estimate1Rm(top.loadKg, top.reps);
    if (e1rm != null) return { value: e1rm, unit: 'kg' };
    return { value: top.loadKg, unit: 'kg' };
  }
  if (top && top.reps > 0) return { value: top.reps, unit: 'reps' };
  if (session.workingVolumeKg > 0) return { value: session.workingVolumeKg, unit: 'vol' };
  return { value: 0, unit: 'reps' };
}

/** Sessions oldest → newest for left-to-right charts. */
export function buildLiftSessionPoints(sessions: ExerciseSessionRecord[]): LiftSessionPoint[] {
  return [...sessions].reverse().map((session) => {
    const top = session.topWorkingSet;
    const metric = chartMetric(session);
    return {
      date: session.date,
      topLoadKg: top?.loadKg ?? null,
      topReps: top?.reps ?? null,
      chartValue: metric.value,
      chartUnit: metric.unit,
      volumeKg: session.workingVolumeKg,
      setCount: session.workingSets.length || session.sets.length,
    };
  });
}

export function formatLiftTopSet(loadKg: number | null, reps: number | null): string {
  if (loadKg != null && loadKg > 0 && reps != null) return `${loadKg}×${reps}`;
  if (reps != null) return `${reps} reps`;
  if (loadKg != null && loadKg > 0) return `${loadKg} kg`;
  return '—';
}

export function chartMetricLabel(unit: LiftSessionPoint['chartUnit']): string {
  if (unit === 'kg') return 'Est. 1RM';
  if (unit === 'vol') return 'Volume';
  return 'Top reps';
}
