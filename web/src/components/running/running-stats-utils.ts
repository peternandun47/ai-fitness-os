import type { RunningDashboardRun, RunningPeriodStats } from '../../lib/api';

export const RUN_EMPTY = '-';

export function aggregateRunOnlyStats(runs: RunningDashboardRun[]): RunningPeriodStats {
  const runOnly = runs.filter((r) => r.activityKind === 'run');
  let distanceKm = 0;
  let movingMin = 0;
  let elevationM = 0;
  let hrWeighted = 0;
  let hrMin = 0;

  for (const r of runOnly) {
    distanceKm += r.distanceKm ?? 0;
    movingMin += r.durationMin;
    elevationM += r.elevationM ?? 0;
    if (r.avgHr != null && r.durationMin > 0) {
      hrWeighted += r.avgHr * r.durationMin;
      hrMin += r.durationMin;
    }
  }

  const avgPaceMinPerKm =
    distanceKm > 0 && movingMin > 0 ? Math.round((movingMin / distanceKm) * 10) / 10 : null;

  return {
    runs: runOnly.length,
    distanceKm: Math.round(distanceKm * 10) / 10,
    movingMin,
    elevationM: Math.round(elevationM),
    avgPaceMinPerKm,
    avgHr: hrMin > 0 ? Math.round(hrWeighted / hrMin) : null,
    bestPace5k: null,
    longestRun: null,
  };
}

export function formatDuration(min: number): string {
  if (min <= 0) return '-';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function kmPerWeek(distanceKm: number, days: number): number {
  if (distanceKm <= 0 || days <= 0) return 0;
  return Math.round((distanceKm / days) * 7 * 10) / 10;
}

export function avgPaceFromTotals(distanceKm: number, movingMin: number): number | null {
  if (distanceKm <= 0 || movingMin <= 0) return null;
  return Math.round((movingMin / distanceKm) * 10) / 10;
}

export function daysAgoLabel(isoDate: string, todayIso?: string): string {
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  const a = new Date(isoDate + 'T12:00:00').getTime();
  const b = new Date(today + 'T12:00:00').getTime();
  const days = Math.round((b - a) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return '1 week ago';
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} mo ago`;
}

export function ytdWeeksElapsed(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1, 12);
  return Math.max(1, Math.ceil((now.getTime() - start.getTime()) / (7 * 86400000)));
}
