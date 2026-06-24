import type { CardioSession } from '@ai-fitness-os/shared';
import { compareIsoDatesDesc } from '../utils/dates';
import { getStravaConnectionStatus, fetchStravaAthleteRunStats, listStravaRuns } from './strava';
import type { StravaAthleteRunStats } from './strava';

export interface RunningHighlight {
  date: string;
  name: string;
  distanceKm: number;
  paceMinPerKm: number | null;
  durationMin: number;
}

export interface RunningWeekBucket {
  weekStart: string;
  runs: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
}

export interface RunningPeriodStats {
  runs: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
  avgPaceMinPerKm: number | null;
  avgHr: number | null;
  bestPace5k: RunningHighlight | null;
  longestRun: RunningHighlight | null;
}

export interface RunningDashboard {
  connected: boolean;
  configured: boolean;
  lastSyncAt: string | null;
  rangeDays: number;
  endDate: string;
  period: RunningPeriodStats;
  thisWeek: RunningPeriodStats;
  weeklyVolume: RunningWeekBucket[];
  stravaTotals: StravaAthleteRunStats | null;
  runs: CardioSession[];
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split('T')[0];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function weightedAvgHr(runs: CardioSession[]): number | null {
  const weighted = runs.filter((r) => r.avgHr != null && r.durationMin > 0);
  if (!weighted.length) return null;
  const totalMin = weighted.reduce((s, r) => s + r.durationMin, 0);
  const sum = weighted.reduce((s, r) => s + (r.avgHr as number) * r.durationMin, 0);
  return Math.round(sum / totalMin);
}

function periodAvgPace(runs: CardioSession[]): number | null {
  const withDistance = runs.filter((r) => (r.distanceKm ?? 0) > 0 && r.durationMin > 0);
  if (!withDistance.length) return null;
  const totalKm = withDistance.reduce((s, r) => s + (r.distanceKm as number), 0);
  const totalMin = withDistance.reduce((s, r) => s + r.durationMin, 0);
  if (totalKm <= 0) return null;
  return round1(totalMin / totalKm);
}

export function findBestPaceRun(runs: CardioSession[], minDistanceKm = 4.5): RunningHighlight | null {
  let best: RunningHighlight | null = null;
  for (const r of runs) {
    const km = r.distanceKm ?? 0;
    const pace = r.avgPaceMinPerKm;
    if (km < minDistanceKm || pace == null || pace <= 0) continue;
    if (!best || pace < (best.paceMinPerKm as number)) {
      best = {
        date: r.date,
        name: r.name?.trim() || 'Run',
        distanceKm: km,
        paceMinPerKm: pace,
        durationMin: r.durationMin,
      };
    }
  }
  return best;
}

export function findLongestRun(runs: CardioSession[]): RunningHighlight | null {
  let longest: RunningHighlight | null = null;
  for (const r of runs) {
    const km = r.distanceKm ?? 0;
    if (km <= 0) continue;
    if (!longest || km > longest.distanceKm) {
      longest = {
        date: r.date,
        name: r.name?.trim() || 'Run',
        distanceKm: km,
        paceMinPerKm: r.avgPaceMinPerKm ?? null,
        durationMin: r.durationMin,
      };
    }
  }
  return longest;
}

export function aggregateRunningStats(runs: CardioSession[]): RunningPeriodStats {
  let distanceKm = 0;
  let movingMin = 0;
  let elevationM = 0;
  for (const r of runs) {
    distanceKm += r.distanceKm ?? 0;
    movingMin += r.durationMin;
    elevationM += r.elevationM ?? 0;
  }

  return {
    runs: runs.length,
    distanceKm: round1(distanceKm),
    movingMin,
    elevationM: Math.round(elevationM),
    avgPaceMinPerKm: periodAvgPace(runs),
    avgHr: weightedAvgHr(runs),
    bestPace5k: findBestPaceRun(runs),
    longestRun: findLongestRun(runs),
  };
}

export function buildWeeklyRunningVolume(
  runs: CardioSession[],
  weeks: number,
  endDate: string
): RunningWeekBucket[] {
  const buckets = new Map<string, RunningWeekBucket>();

  for (let i = weeks - 1; i >= 0; i--) {
    const anchor = dateDaysAgo(endDate, i * 7);
    const start = weekStartMonday(anchor);
    buckets.set(start, { weekStart: start, runs: 0, distanceKm: 0, movingMin: 0, elevationM: 0 });
  }

  for (const r of runs) {
    const start = weekStartMonday(r.date);
    const bucket = buckets.get(start);
    if (!bucket) continue;
    bucket.runs += 1;
    bucket.distanceKm = round1(bucket.distanceKm + (r.distanceKm ?? 0));
    bucket.movingMin += r.durationMin;
    bucket.elevationM += r.elevationM ?? 0;
  }

  return Array.from(buckets.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

function filterRunsSince(runs: CardioSession[], startDate: string): CardioSession[] {
  return runs.filter((r) => r.date >= startDate);
}

export async function buildRunningDashboard(
  userId: string,
  endDate: string,
  rangeDays = 90
): Promise<RunningDashboard> {
  const days = Math.min(180, Math.max(14, rangeDays));
  const status = await getStravaConnectionStatus(userId);

  const emptyPeriod = aggregateRunningStats([]);

  if (!status.connected) {
    return {
      connected: false,
      configured: status.configured,
      lastSyncAt: null,
      rangeDays: days,
      endDate,
      period: emptyPeriod,
      thisWeek: emptyPeriod,
      weeklyVolume: buildWeeklyRunningVolume([], 8, endDate),
      stravaTotals: null,
      runs: [],
    };
  }

  const periodStart = dateDaysAgo(endDate, days - 1);
  const weekStart = weekStartMonday(endDate);

  const [runs, stravaTotals] = await Promise.all([
    listStravaRuns(userId, days).catch(() => [] as CardioSession[]),
    fetchStravaAthleteRunStats(userId).catch(() => null),
  ]);

  const periodRuns = filterRunsSince(runs, periodStart);
  const thisWeekRuns = filterRunsSince(runs, weekStart);

  return {
    connected: true,
    configured: status.configured,
    lastSyncAt: status.lastSyncAt,
    rangeDays: days,
    endDate,
    period: aggregateRunningStats(periodRuns),
    thisWeek: aggregateRunningStats(thisWeekRuns),
    weeklyVolume: buildWeeklyRunningVolume(periodRuns, 8, endDate),
    stravaTotals,
    runs: [...periodRuns].sort(
      (a, b) => compareIsoDatesDesc(a.date, b.date) || (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? '')
    ),
  };
}
