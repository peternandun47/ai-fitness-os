import type { CardioSession } from '@ai-fitness-os/shared';
import { compareIsoDatesDesc } from '../utils/dates';
import { queryOne } from '../db/client';
import { getStravaConnectionStatus, fetchStravaAthleteRunStats, listStravaRuns } from './strava';
import type { StravaAthleteRunStats } from './strava';
import { getWhoopConnectionStatus } from './whoop';
import { getWhoopTrendExtrasByDates } from './whoop-detail';
import type { WhoopWorkoutDetail } from './whoop-detail';
import { isRunSport } from './cardio-context';
import type { ImportedWorkoutRow } from './cardio-context';
import { sessionOverlapsWhoopWorkout } from './wearable-dedup';
import { buildAthleteContext } from './athlete-context';
import { weeklyCardioGoalMinutes } from './ui-context';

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
  /** km change vs prior week bucket (null if no prior data). */
  distanceDeltaKm: number | null;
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

export interface RunningWeekOverWeek {
  distanceKmDelta: number;
  runsDelta: number;
  movingMinDelta: number;
  /** Positive = slower pace (sec/km). */
  avgPaceDeltaSec: number | null;
  volumeChangePct: number | null;
}

export interface RunningWeeklyTarget {
  minutesGoal: number;
  distanceKmGoal: number;
  minutesRemaining: number;
  distanceKmRemaining: number;
}

export interface RunningCoachContext {
  recoveryBand: string;
  whoopRecoveryPct: number | null;
  strainToday: number | null;
  cardioRecommendation: string;
  weeklyCardioMinutes: number;
  weeklyCardioGoalMinutes: number;
  loadCaution: boolean;
  nextAction: RunningNextAction | null;
}

export type RunningProgressChipTone = 'good' | 'warn' | 'neutral' | 'caution';

export interface RunningProgressChip {
  label: string;
  tone: RunningProgressChipTone;
}

export interface RunningNextAction {
  kind: 'rest' | 'easy' | 'quality';
  label: string;
  detail: string;
  prefill: string;
}

export interface RunningDashboardRun extends CardioSession {
  sources: Array<'strava' | 'whoop'>;
  whoopStrain?: number | null;
  paceDeltaSecPerKm?: number | null;
  hrDeltaBpm?: number | null;
}

export interface RunningPrs {
  bestPace: (RunningHighlight & { qualifies5k: boolean }) | null;
  longestRun: RunningHighlight | null;
  longestDuration: RunningHighlight | null;
}

export interface RunningDashboard {
  connected: boolean;
  stravaConnected: boolean;
  whoopConnected: boolean;
  hasRunData: boolean;
  configured: boolean;
  lastSyncAt: string | null;
  rangeDays: number;
  endDate: string;
  period: RunningPeriodStats;
  thisWeek: RunningPeriodStats;
  lastWeek: RunningPeriodStats;
  weekOverWeek: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  progressInsight: string;
  progressChips: RunningProgressChip[];
  fourWeekAvgDistanceKm: number | null;
  coach: RunningCoachContext | null;
  prs: RunningPrs;
  weeklyVolume: RunningWeekBucket[];
  stravaTotals: StravaAthleteRunStats | null;
  runs: RunningDashboardRun[];
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function listDatesInclusive(start: string, end: string): string[] {
  const dates: string[] = [];
  let cur = start;
  while (cur <= end) {
    dates.push(cur);
    cur = dateDaysAgo(cur, -1);
  }
  return dates;
}

export function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split('T')[0];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function coerceNum(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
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

export function findLongestDurationRun(runs: CardioSession[]): RunningHighlight | null {
  let longest: RunningHighlight | null = null;
  for (const r of runs) {
    if (r.durationMin <= 0) continue;
    if (!longest || r.durationMin > longest.durationMin) {
      longest = {
        date: r.date,
        name: r.name?.trim() || 'Run',
        distanceKm: r.distanceKm ?? 0,
        paceMinPerKm: r.avgPaceMinPerKm ?? null,
        durationMin: r.durationMin,
      };
    }
  }
  return longest;
}

export function buildRunningPrs(runs: CardioSession[]): RunningPrs {
  const best5k = findBestPaceRun(runs, 4.5);
  const bestAny = best5k ?? findBestPaceRun(runs, 0);
  return {
    bestPace: bestAny ? { ...bestAny, qualifies5k: best5k != null } : null,
    longestRun: findLongestRun(runs),
    longestDuration: findLongestDurationRun(runs),
  };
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

export function buildWeekOverWeek(
  thisWeek: RunningPeriodStats,
  lastWeek: RunningPeriodStats
): RunningWeekOverWeek {
  const volumeChangePct =
    lastWeek.distanceKm > 0
      ? Math.round(((thisWeek.distanceKm - lastWeek.distanceKm) / lastWeek.distanceKm) * 100)
      : null;

  let avgPaceDeltaSec: number | null = null;
  if (thisWeek.avgPaceMinPerKm != null && lastWeek.avgPaceMinPerKm != null) {
    avgPaceDeltaSec = Math.round((thisWeek.avgPaceMinPerKm - lastWeek.avgPaceMinPerKm) * 60);
  }

  return {
    distanceKmDelta: round1(thisWeek.distanceKm - lastWeek.distanceKm),
    runsDelta: thisWeek.runs - lastWeek.runs,
    movingMinDelta: thisWeek.movingMin - lastWeek.movingMin,
    avgPaceDeltaSec,
    volumeChangePct,
  };
}

export function fourWeekAvgDistance(weeklyVolume: RunningWeekBucket[], currentWeekStart: string): number | null {
  const prior = weeklyVolume.filter((w) => w.weekStart < currentWeekStart && w.runs > 0);
  if (!prior.length) return null;
  const last4 = prior.slice(-4);
  const avg = last4.reduce((s, w) => s + w.distanceKm, 0) / last4.length;
  return round1(avg);
}

export function weeklyDistanceTarget(weeklyVolume: RunningWeekBucket[], currentWeekStart: string): number {
  const avg = fourWeekAvgDistance(weeklyVolume, currentWeekStart);
  return avg != null ? Math.max(avg, 5) : 20;
}

export function buildProgressInsight(input: {
  thisWeek: RunningPeriodStats;
  lastWeek: RunningPeriodStats;
  wow: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  fourWeekAvgDistanceKm: number | null;
  recoveryBand?: string | null;
}): string {
  const { thisWeek, lastWeek, wow, weeklyTarget, fourWeekAvgDistanceKm, recoveryBand } = input;
  const parts: string[] = [];

  if (thisWeek.runs === 0) {
    if (lastWeek.distanceKm > 0) {
      parts.push(`No runs yet — last week ${lastWeek.distanceKm} km`);
    } else if (fourWeekAvgDistanceKm != null) {
      parts.push(`No runs yet — 4-week avg ${fourWeekAvgDistanceKm} km/wk`);
    } else {
      parts.push('No runs this week yet');
    }
  } else if (lastWeek.distanceKm > 0 && wow.volumeChangePct != null) {
    if (wow.volumeChangePct > 15) parts.push(`Volume up ${wow.volumeChangePct}% vs last week`);
    else if (wow.volumeChangePct < -15) parts.push(`Volume down ${Math.abs(wow.volumeChangePct)}% vs last week`);
    else parts.push('Volume steady vs last week');
  } else if (thisWeek.distanceKm > 0) {
    parts.push(`${thisWeek.distanceKm} km so far this week`);
  }

  const volSimilar =
    lastWeek.distanceKm === 0 || wow.volumeChangePct == null || Math.abs(wow.volumeChangePct) <= 10;
  if (
    volSimilar &&
    thisWeek.avgPaceMinPerKm != null &&
    lastWeek.avgPaceMinPerKm != null &&
    wow.avgPaceDeltaSec != null
  ) {
    if (wow.avgPaceDeltaSec < -5) {
      parts.push(`Pace improved ${Math.round(-wow.avgPaceDeltaSec)} sec/km`);
    } else if (wow.avgPaceDeltaSec > 5) {
      parts.push('Pace slower at similar volume');
    }
  }

  if (weeklyTarget.minutesRemaining > 0 && thisWeek.movingMin > 0) {
    parts.push(`${weeklyTarget.minutesRemaining} min to weekly cardio goal`);
  }

  if ((wow.volumeChangePct ?? 0) > 20 && recoveryBand === 'poor') {
    parts.push('high volume jump — watch recovery');
  }

  return parts.join(' · ') || 'Keep building consistency week over week';
}

export function buildProgressChips(input: {
  thisWeek: RunningPeriodStats;
  lastWeek: RunningPeriodStats;
  wow: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  recoveryBand?: string | null;
  loadCaution?: boolean;
}): RunningProgressChip[] {
  const { thisWeek, lastWeek, wow, weeklyTarget, recoveryBand, loadCaution } = input;
  const chips: RunningProgressChip[] = [];

  if (thisWeek.runs === 0) {
    chips.push({ label: 'No runs yet', tone: 'neutral' });
  } else if (weeklyTarget.minutesRemaining <= 0) {
    chips.push({ label: 'Cardio goal met', tone: 'good' });
  } else if (weeklyTarget.minutesRemaining <= weeklyTarget.minutesGoal * 0.35) {
    chips.push({ label: 'On track', tone: 'good' });
  } else {
    chips.push({ label: `${weeklyTarget.minutesRemaining} min to goal`, tone: 'warn' });
  }

  if (lastWeek.distanceKm > 0 && wow.volumeChangePct != null && Math.abs(wow.volumeChangePct) >= 8) {
    const up = wow.volumeChangePct > 0;
    const big = Math.abs(wow.volumeChangePct) >= 15;
    chips.push({
      label: up ? `↑${wow.volumeChangePct}% volume` : `↓${Math.abs(wow.volumeChangePct)}% volume`,
      tone: up && loadCaution ? 'caution' : up && big ? 'good' : 'neutral',
    });
  } else if (thisWeek.runs > 0 && lastWeek.distanceKm > 0) {
    chips.push({ label: 'Volume steady', tone: 'neutral' });
  }

  const volSimilar =
    lastWeek.distanceKm === 0 || wow.volumeChangePct == null || Math.abs(wow.volumeChangePct) <= 10;
  if (
    volSimilar &&
    wow.avgPaceDeltaSec != null &&
    thisWeek.avgPaceMinPerKm != null &&
    lastWeek.avgPaceMinPerKm != null
  ) {
    if (wow.avgPaceDeltaSec < -5) {
      chips.push({ label: 'Pace improving', tone: 'good' });
    } else if (wow.avgPaceDeltaSec > 5) {
      chips.push({ label: 'Hold pace', tone: 'warn' });
    }
  }

  if (recoveryBand === 'good') chips.push({ label: 'Recovery green', tone: 'good' });
  else if (recoveryBand === 'moderate') chips.push({ label: 'Recovery moderate', tone: 'warn' });
  else if (recoveryBand === 'poor') chips.push({ label: 'Recovery low', tone: 'caution' });

  if (loadCaution) chips.push({ label: 'Load spike', tone: 'caution' });

  return chips;
}

export function buildNextRunAction(input: {
  readiness: string;
  loadCaution: boolean;
  recoveryBand: string;
  weeklyTarget: RunningWeeklyTarget;
  ranToday: boolean;
}): RunningNextAction {
  const { readiness, loadCaution, recoveryBand, weeklyTarget, ranToday } = input;

  if (loadCaution || readiness === 'recover' || recoveryBand === 'poor') {
    return {
      kind: 'rest',
      label: 'Rest or walk',
      detail: ranToday
        ? 'You already ran today — prioritize recovery after this week’s load.'
        : 'Recovery and load suggest holding off hard running today.',
      prefill: 'Should I back off running this week given my volume jump and recovery?',
    };
  }

  if (readiness === 'cap' || recoveryBand === 'moderate') {
    return {
      kind: 'easy',
      label: 'Easy run',
      detail: '30–45 min conversational pace — no intervals.',
      prefill: 'What pace and duration for an easy run today given my recovery?',
    };
  }

  if (weeklyTarget.minutesRemaining > weeklyTarget.minutesGoal * 0.4) {
    return {
      kind: 'easy',
      label: 'Bank easy miles',
      detail: `${weeklyTarget.minutesRemaining} min left toward your weekly cardio goal.`,
      prefill: 'How should I build easy cardio minutes toward my weekly goal?',
    };
  }

  return {
    kind: 'quality',
    label: 'Quality session OK',
    detail: 'Recovery supports strides or tempo if you want intensity.',
    prefill: 'Is a quality run appropriate today, or should I keep it easy?',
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
    buckets.set(start, { weekStart: start, runs: 0, distanceKm: 0, movingMin: 0, elevationM: 0, distanceDeltaKm: null });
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

  const sorted = Array.from(buckets.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    cur.distanceDeltaKm =
      prev.runs > 0 || cur.runs > 0 ? round1(cur.distanceKm - prev.distanceKm) : null;
  }
  return sorted;
}

function filterRunsSince(runs: RunningDashboardRun[], startDate: string): RunningDashboardRun[] {
  return runs.filter((r) => r.date >= startDate);
}

function filterRunsBetween(
  runs: RunningDashboardRun[],
  start: string,
  endExclusive: string
): RunningDashboardRun[] {
  return runs.filter((r) => r.date >= start && r.date < endExclusive);
}

function whoopWorkoutToRun(date: string, w: WhoopWorkoutDetail): RunningDashboardRun {
  return {
    sport: w.type,
    date,
    name: w.type.replace(/_/g, ' '),
    startTimeLocal: w.startTimeLocal,
    durationMin: w.durationMin,
    distanceKm: null,
    calories: w.calories,
    avgHr: w.avgHr,
    maxHr: w.maxHr,
    avgPaceMinPerKm: null,
    sources: ['whoop'],
    whoopStrain: w.strain,
  };
}

export async function listWhoopRuns(
  userId: string,
  startDate: string,
  endDate: string
): Promise<RunningDashboardRun[]> {
  const dates = listDatesInclusive(startDate, endDate);
  const extras = await getWhoopTrendExtrasByDates(userId, dates);
  const runs: RunningDashboardRun[] = [];

  for (const date of dates) {
    const day = extras.get(date);
    if (!day) continue;
    day.workouts.forEach((w) => {
      if (!isRunSport(w.type)) return;
      runs.push(whoopWorkoutToRun(date, w));
    });
  }
  return runs;
}

function whoopToImportedRow(w: WhoopWorkoutDetail): ImportedWorkoutRow {
  return {
    type: w.type,
    durationMin: w.durationMin,
    calories: w.calories ?? undefined,
    avgHr: w.avgHr ?? undefined,
    startTimeLocal: w.startTimeLocal ?? undefined,
  };
}

export function mergeRunningSources(
  stravaRuns: CardioSession[],
  whoopRuns: RunningDashboardRun[]
): RunningDashboardRun[] {
  const merged: RunningDashboardRun[] = stravaRuns.map((s) => ({
    ...s,
    sources: ['strava'] as Array<'strava' | 'whoop'>,
  }));

  const absorbedWhoop = new Set<number>();

  for (let wi = 0; wi < whoopRuns.length; wi++) {
    const w = whoopRuns[wi];
    const row = whoopToImportedRow({
      type: w.sport,
      durationMin: w.durationMin,
      strain: w.whoopStrain ?? null,
      avgHr: w.avgHr ?? null,
      maxHr: w.maxHr ?? null,
      calories: w.calories ?? null,
      startTimeLocal: w.startTimeLocal ?? null,
    });
    const matchIdx = merged.findIndex(
      (s) => s.date === w.date && sessionOverlapsWhoopWorkout(s, row)
    );
    if (matchIdx >= 0) {
      const m = merged[matchIdx];
      if (!m.sources.includes('whoop')) m.sources = [...m.sources, 'whoop'];
      if (m.calories == null && w.calories != null) m.calories = w.calories;
      if (m.avgHr == null && w.avgHr != null) m.avgHr = w.avgHr;
      m.whoopStrain = w.whoopStrain ?? m.whoopStrain;
      absorbedWhoop.add(wi);
    }
  }

  for (let wi = 0; wi < whoopRuns.length; wi++) {
    if (!absorbedWhoop.has(wi)) merged.push(whoopRuns[wi]);
  }

  return merged.sort(
    (a, b) =>
      compareIsoDatesDesc(a.date, b.date) ||
      (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? '')
  );
}

function runSortKey(r: RunningDashboardRun): string {
  return `${r.date}T${r.startTimeLocal ?? '99:99'}`;
}

export function findSimilarPriorRun(
  run: RunningDashboardRun,
  history: RunningDashboardRun[],
  weeksBack = 8
): RunningDashboardRun | null {
  const km = run.distanceKm ?? 0;
  if (km <= 0) return null;

  const minDate = dateDaysAgo(run.date, weeksBack * 7);
  const minKm = km - 1;
  const maxKm = km + 1;
  const selfKey = runSortKey(run);

  const candidates = history.filter((r) => {
    if (runSortKey(r) >= selfKey) return false;
    if (r.date < minDate) return false;
    const d = r.distanceKm ?? 0;
    return d >= minKm && d <= maxKm;
  });

  candidates.sort((a, b) => runSortKey(b).localeCompare(runSortKey(a)));
  return candidates[0] ?? null;
}

export function enrichRunsWithComparisons(runs: RunningDashboardRun[]): RunningDashboardRun[] {
  const sorted = [...runs].sort((a, b) => runSortKey(a).localeCompare(runSortKey(b)));
  return runs.map((run) => {
    const prior = findSimilarPriorRun(run, sorted);
    if (!prior) return run;

    let paceDeltaSecPerKm: number | null = null;
    if (
      run.avgPaceMinPerKm != null &&
      prior.avgPaceMinPerKm != null &&
      run.avgPaceMinPerKm > 0 &&
      prior.avgPaceMinPerKm > 0
    ) {
      paceDeltaSecPerKm = Math.round((run.avgPaceMinPerKm - prior.avgPaceMinPerKm) * 60);
    }

    let hrDeltaBpm: number | null = null;
    if (run.avgHr != null && prior.avgHr != null) {
      hrDeltaBpm = Math.round(run.avgHr - prior.avgHr);
    }

    return { ...run, paceDeltaSecPerKm, hrDeltaBpm };
  });
}

function emptyDashboard(
  partial: Pick<RunningDashboard, 'connected' | 'stravaConnected' | 'whoopConnected' | 'hasRunData' | 'configured' | 'lastSyncAt' | 'rangeDays' | 'endDate' | 'coach'>
): RunningDashboard {
  const emptyPeriod = aggregateRunningStats([]);
  const emptyWow = buildWeekOverWeek(emptyPeriod, emptyPeriod);
  const weeklyVolume = buildWeeklyRunningVolume([], 8, partial.endDate);
  const weekStart = weekStartMonday(partial.endDate);
  const minutesGoal = partial.coach?.weeklyCardioGoalMinutes ?? 300;
  const distanceKmGoal = weeklyDistanceTarget(weeklyVolume, weekStart);

  return {
    ...partial,
    period: emptyPeriod,
    thisWeek: emptyPeriod,
    lastWeek: emptyPeriod,
    weekOverWeek: emptyWow,
    weeklyTarget: {
      minutesGoal,
      distanceKmGoal,
      minutesRemaining: minutesGoal,
      distanceKmRemaining: distanceKmGoal,
    },
    progressInsight: 'Connect Strava or WHOOP to track running progression',
    progressChips: [],
    fourWeekAvgDistanceKm: null,
    prs: buildRunningPrs([]),
    weeklyVolume,
    stravaTotals: null,
    runs: [],
  };
}

export async function buildRunningDashboard(
  userId: string,
  endDate: string,
  rangeDays = 90
): Promise<RunningDashboard> {
  const feedDays = Math.min(180, Math.max(14, rangeDays));
  const fetchDays = 180;
  const [stravaStatus, whoopStatus, profile, athleteCtx] = await Promise.all([
    getStravaConnectionStatus(userId),
    getWhoopConnectionStatus(userId),
    queryOne<{ sports: string[] }>(
      'SELECT sports FROM user_profile_constraints WHERE user_id = $1',
      [userId]
    ),
    buildAthleteContext(userId, endDate).catch(() => null),
  ]);

  const sports = profile?.sports ?? [];
  const minutesGoal = weeklyCardioGoalMinutes(sports);
  const weekStart = weekStartMonday(endDate);
  const lastWeekStart = dateDaysAgo(weekStart, 7);

  const coach: RunningCoachContext | null = athleteCtx
    ? {
        recoveryBand: athleteCtx.recommendationInput.recoveryBand,
        whoopRecoveryPct: coerceNum(athleteCtx.recommendationInput.whoopRecoveryPct),
        strainToday: coerceNum(athleteCtx.recommendationInput.whoopStrainToday),
        cardioRecommendation: athleteCtx.recommendation.cardioRecommendation,
        weeklyCardioMinutes: athleteCtx.wearableSnapshot.cardio.weeklyMinutes,
        weeklyCardioGoalMinutes: minutesGoal,
        loadCaution: false,
        nextAction: null,
      }
    : null;

  const feedStart = dateDaysAgo(endDate, feedDays - 1);
  const fetchStart = dateDaysAgo(endDate, fetchDays - 1);
  const volumeStart = dateDaysAgo(endDate, 8 * 7 - 1);

  const [stravaRuns, whoopRuns, stravaTotals] = await Promise.all([
    stravaStatus.connected
      ? listStravaRuns(userId, fetchDays).catch(() => [] as CardioSession[])
      : Promise.resolve([] as CardioSession[]),
    whoopStatus.connected
      ? listWhoopRuns(userId, fetchStart, endDate).catch(() => [] as RunningDashboardRun[])
      : Promise.resolve([] as RunningDashboardRun[]),
    stravaStatus.connected
      ? fetchStravaAthleteRunStats(userId).catch(() => null)
      : Promise.resolve(null),
  ]);

  const merged = enrichRunsWithComparisons(mergeRunningSources(stravaRuns, whoopRuns));
  const hasRunData = merged.length > 0;
  const connected = stravaStatus.connected || whoopStatus.connected || hasRunData;

  const lastSyncAt = [stravaStatus.lastSyncAt, whoopStatus.lastSyncAt]
    .filter(Boolean)
    .sort()
    .pop() ?? null;

  if (!connected && !hasRunData) {
    return emptyDashboard({
      connected: false,
      stravaConnected: stravaStatus.connected,
      whoopConnected: whoopStatus.connected,
      hasRunData: false,
      configured: stravaStatus.configured,
      lastSyncAt: null,
      rangeDays: feedDays,
      endDate,
      coach,
    });
  }

  const periodRuns = filterRunsSince(merged, feedStart);
  const volumeRuns = filterRunsSince(merged, volumeStart);
  const thisWeekRuns = filterRunsSince(merged, weekStart);
  const lastWeekRuns = filterRunsBetween(merged, lastWeekStart, weekStart);
  const prs = buildRunningPrs(merged);

  const period = aggregateRunningStats(periodRuns);
  const thisWeek = aggregateRunningStats(thisWeekRuns);
  const lastWeek = aggregateRunningStats(lastWeekRuns);
  const wow = buildWeekOverWeek(thisWeek, lastWeek);
  const weeklyVolume = buildWeeklyRunningVolume(volumeRuns, 8, endDate);
  const distanceKmGoal = weeklyDistanceTarget(weeklyVolume, weekStart);
  const fourWeekAvg = fourWeekAvgDistance(weeklyVolume, weekStart);

  const weeklyTarget: RunningWeeklyTarget = {
    minutesGoal,
    distanceKmGoal,
    minutesRemaining: Math.max(0, minutesGoal - thisWeek.movingMin),
    distanceKmRemaining: Math.max(0, round1(distanceKmGoal - thisWeek.distanceKm)),
  };

  if (coach) {
    coach.loadCaution = (wow.volumeChangePct ?? 0) > 20 && coach.recoveryBand === 'poor';
    if (athleteCtx) {
      coach.nextAction = buildNextRunAction({
        readiness: athleteCtx.recommendation.readiness,
        loadCaution: coach.loadCaution,
        recoveryBand: coach.recoveryBand,
        weeklyTarget,
        ranToday: thisWeekRuns.some((r) => r.date === endDate),
      });
    }
  }

  const progressInsight = buildProgressInsight({
    thisWeek,
    lastWeek,
    wow,
    weeklyTarget,
    fourWeekAvgDistanceKm: fourWeekAvg,
    recoveryBand: coach?.recoveryBand,
  });

  const progressChips = buildProgressChips({
    thisWeek,
    lastWeek,
    wow,
    weeklyTarget,
    recoveryBand: coach?.recoveryBand,
    loadCaution: coach?.loadCaution,
  });

  return {
    connected: true,
    stravaConnected: stravaStatus.connected,
    whoopConnected: whoopStatus.connected,
    hasRunData,
    configured: stravaStatus.configured,
    lastSyncAt,
    rangeDays: feedDays,
    endDate,
    period,
    thisWeek,
    lastWeek,
    weekOverWeek: wow,
    weeklyTarget,
    progressInsight,
    progressChips,
    fourWeekAvgDistanceKm: fourWeekAvg,
    coach,
    prs,
    weeklyVolume,
    stravaTotals,
    runs: periodRuns,
  };
}
