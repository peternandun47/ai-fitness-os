import type { CardioSession } from '@ai-fitness-os/shared';
import { compareIsoDatesDesc } from '../utils/dates';
import { queryOne } from '../db/client';
import { getStravaConnectionStatus, fetchStravaAthleteRunStats, listStravaRunsCached } from './strava';
import { buildDeterministicRunningNarrative } from './running-insights-llm';
import type { StravaAthleteRunStats } from './strava';
import { getWhoopConnectionStatus } from './whoop';
import { getWhoopTrendExtrasByDates } from './whoop-detail';
import type { WhoopWorkoutDetail } from './whoop-detail';
import { classifyRunWalk, isRunSport } from './cardio-context';
import type { ImportedWorkoutRow } from './cardio-context';
import { sessionOverlapsWhoopWorkout } from './wearable-dedup';
import { buildAthleteContext } from './athlete-context';
import { weeklyCardioGoalMinutes, weeklyCardioGoalNote } from './ui-context';

export interface RunningHighlight {
  date: string;
  name: string;
  distanceKm: number;
  paceMinPerKm: number | null;
  durationMin: number;
  elevationM?: number;
}

export interface RunningWeekBucket {
  weekStart: string;
  run: RunningModalityStats;
  walk: RunningModalityStats;
  runs: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
  /** km change vs prior week bucket (null if no prior data). */
  distanceDeltaKm: number | null;
  activities: RunningDashboardRun[];
}

export interface RunningModalityStats {
  sessions: number;
  distanceKm: number;
  movingMin: number;
  avgPaceMinPerKm: number | null;
}

export interface RunningWeekModalities {
  run: RunningModalityStats;
  walk: RunningModalityStats;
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
  /** Auto-derived; null when there is no 4-week run history to compare against. */
  distanceKmGoal: number | null;
  minutesRemaining: number;
  distanceKmRemaining: number | null;
  /** Why the cardio minute baseline exists - not a user-configured target. */
  minutesGoalNote: string;
  /** Shown when distanceKmGoal is set from recent running volume. */
  distanceKmGoalNote: string | null;
}

export interface RunningCoachContext {
  recoveryBand: string;
  readiness: 'push' | 'cap' | 'recover';
  whoopRecoveryPct: number | null;
  strainToday: number | null;
  caloriesRemaining: number;
  proteinRemaining: number;
  /** @deprecated Use structured fields - kept for API compat */
  cardioRecommendation: string;
  weeklyCardioMinutes: number;
  /** Run + walk minutes, calendar week (Mon–today), deduped Strava/WHOOP - matches Running hero. */
  weeklyCardioGoalMinutes: number;
  loadCaution: boolean;
  nextAction: RunningNextAction | null;
}

export type RunningProgressChipTone = 'good' | 'warn' | 'neutral' | 'caution';

export interface RunningProgressChip {
  label: string;
  tone: RunningProgressChipTone;
}

export type RunningInsightTone = 'positive' | 'neutral' | 'caution';
export type RunningInsightCategory = 'distance' | 'pace' | 'time' | 'health';

export interface RunningInsight {
  category: RunningInsightCategory;
  title: string;
  metric: string;
  body: string;
  tone: RunningInsightTone;
}

export interface RunningInsightsBundle {
  weekly: RunningInsight[];
  monthly: RunningInsight[];
  weeklyNarrative: RunningNarrativeInsight | null;
  monthlyNarrative: RunningNarrativeInsight | null;
}

export interface RunningNarrativeInsight {
  headline: string;
  summary: string;
  performance: string;
  health: string;
  suggestion: string;
  source: 'llm' | 'rules';
}

export interface RunningNextAction {
  kind: 'rest' | 'easy' | 'quality';
  label: string;
  detail: string;
  prefill: string;
}

export interface RunningDashboardRun extends CardioSession {
  sources: Array<'strava' | 'whoop'>;
  activityKind: 'run' | 'walk';
  whoopStrain?: number | null;
  paceDeltaSecPerKm?: number | null;
  hrDeltaBpm?: number | null;
}

export interface RunningPrs {
  bestPace: (RunningHighlight & { qualifies5k: boolean }) | null;
  longestRun: RunningHighlight | null;
  longestDuration: RunningHighlight | null;
  mostElevation: RunningHighlight | null;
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
  thisWeekModalities: RunningWeekModalities;
  lastWeekModalities: RunningWeekModalities;
  weekOverWeek: RunningWeekOverWeek;
  weekOverWeekRun: RunningWeekOverWeek;
  weekOverWeekWalk: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  progressInsight: string;
  progressChips: RunningProgressChip[];
  insights: RunningInsightsBundle;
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
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayNum = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayNum}`;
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

function emptyModalityStats(): RunningModalityStats {
  return { sessions: 0, distanceKm: 0, movingMin: 0, avgPaceMinPerKm: null };
}

export function aggregateModalityStats(
  runs: CardioSession[],
  kind: 'run' | 'walk'
): RunningModalityStats {
  const sessions = runs.filter((r) => classifyRunWalk(r.sport) === kind);
  let distanceKm = 0;
  let movingMin = 0;
  for (const r of sessions) {
    distanceKm += r.distanceKm ?? 0;
    movingMin += r.durationMin;
  }
  return {
    sessions: sessions.length,
    distanceKm: round1(distanceKm),
    movingMin,
    avgPaceMinPerKm: periodAvgPace(sessions),
  };
}

export function findMostElevationRun(runs: CardioSession[]): RunningHighlight | null {
  let best: RunningHighlight | null = null;
  for (const r of runs) {
    const elev = r.elevationM ?? 0;
    if (elev <= 0) continue;
    if (!best || elev > (best.elevationM ?? 0)) {
      best = {
        date: r.date,
        name: r.name?.trim() || 'Run',
        distanceKm: r.distanceKm ?? 0,
        paceMinPerKm: r.avgPaceMinPerKm ?? null,
        durationMin: r.durationMin,
        elevationM: Math.round(elev),
      };
    }
  }
  return best;
}

export function buildRunningPrs(runs: CardioSession[]): RunningPrs {
  const runOnly = runs.filter((r) => classifyRunWalk(r.sport) === 'run');
  const best5k = findBestPaceRun(runOnly, 4.5);
  const bestAny = best5k ?? findBestPaceRun(runOnly, 0);
  return {
    bestPace: bestAny ? { ...bestAny, qualifies5k: best5k != null } : null,
    longestRun: findLongestRun(runOnly),
    longestDuration: findLongestDurationRun(runOnly),
    mostElevation: findMostElevationRun(runOnly),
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

function modalityToPeriodStats(m: RunningModalityStats): RunningPeriodStats {
  return {
    runs: m.sessions,
    distanceKm: m.distanceKm,
    movingMin: m.movingMin,
    elevationM: 0,
    avgPaceMinPerKm: m.avgPaceMinPerKm,
    avgHr: null,
    bestPace5k: null,
    longestRun: null,
  };
}

export function buildWeekOverWeekForModality(
  thisWeek: RunningModalityStats,
  lastWeek: RunningModalityStats
): RunningWeekOverWeek {
  return buildWeekOverWeek(modalityToPeriodStats(thisWeek), modalityToPeriodStats(lastWeek));
}

export function fourWeekAvgDistance(weeklyVolume: RunningWeekBucket[], currentWeekStart: string): number | null {
  const prior = weeklyVolume.filter((w) => w.weekStart < currentWeekStart && w.run.sessions > 0);
  if (!prior.length) return null;
  const last4 = prior.slice(-4);
  const avg = last4.reduce((s, w) => s + w.run.distanceKm, 0) / last4.length;
  return round1(avg);
}

export function weeklyDistanceTarget(weeklyVolume: RunningWeekBucket[], currentWeekStart: string): number | null {
  return fourWeekAvgDistance(weeklyVolume, currentWeekStart);
}

export function buildProgressInsight(input: {
  thisWeekRun: RunningModalityStats;
  thisWeekWalk: RunningModalityStats;
  lastWeekRun: RunningModalityStats;
  wowRun: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  fourWeekAvgDistanceKm: number | null;
  recoveryBand?: string | null;
  thisWeekMovingMinTotal: number;
}): string {
  const {
    thisWeekRun,
    thisWeekWalk,
    lastWeekRun,
    wowRun,
    weeklyTarget,
    fourWeekAvgDistanceKm,
    recoveryBand,
    thisWeekMovingMinTotal,
  } = input;
  const parts: string[] = [];

  if (thisWeekRun.sessions === 0) {
    if (thisWeekWalk.sessions > 0) {
      parts.push(`No runs. ${thisWeekWalk.sessions} walk(s), ${thisWeekWalk.distanceKm} km this week`);
    } else if (lastWeekRun.distanceKm > 0) {
      parts.push(`No runs yet. Last week ${lastWeekRun.distanceKm} km running`);
    } else if (fourWeekAvgDistanceKm != null) {
      parts.push(`No runs yet. 4-week avg ${fourWeekAvgDistanceKm} km/wk`);
    } else {
      parts.push('No runs this week yet');
    }
  } else if (lastWeekRun.distanceKm > 0 && wowRun.volumeChangePct != null) {
    if (wowRun.volumeChangePct > 15) parts.push(`Run volume up ${wowRun.volumeChangePct}% vs last week`);
    else if (wowRun.volumeChangePct < -15) parts.push(`Run volume down ${Math.abs(wowRun.volumeChangePct)}% vs last week`);
    else parts.push('Run volume steady vs last week');
  } else if (thisWeekRun.distanceKm > 0) {
    parts.push(`${thisWeekRun.distanceKm} km running so far this week`);
  }

  const volSimilar =
    lastWeekRun.distanceKm === 0 || wowRun.volumeChangePct == null || Math.abs(wowRun.volumeChangePct) <= 10;
  if (
    volSimilar &&
    wowRun.avgPaceDeltaSec != null &&
    thisWeekRun.avgPaceMinPerKm != null &&
    lastWeekRun.avgPaceMinPerKm != null
  ) {
    if (wowRun.avgPaceDeltaSec < -5) {
      parts.push(`Pace improved ${Math.round(-wowRun.avgPaceDeltaSec)} sec/km`);
    } else if (wowRun.avgPaceDeltaSec > 5) {
      parts.push('Pace slower at similar volume');
    }
  }

  if (weeklyTarget.minutesRemaining > 0 && thisWeekMovingMinTotal > 0) {
    parts.push(`${weeklyTarget.minutesRemaining} min to weekly cardio goal`);
  }

  if ((wowRun.volumeChangePct ?? 0) > 20 && recoveryBand === 'poor') {
    parts.push('high run volume jump. Watch recovery');
  }

  return parts.join(' · ') || 'Keep building consistency week over week';
}

export function buildProgressChips(input: {
  thisWeekRun: RunningModalityStats;
  thisWeekWalk: RunningModalityStats;
  lastWeekRun: RunningModalityStats;
  wowRun: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  thisWeekMovingMinTotal: number;
  recoveryBand?: string | null;
  loadCaution?: boolean;
}): RunningProgressChip[] {
  const {
    thisWeekRun,
    thisWeekWalk,
    lastWeekRun,
    wowRun,
    weeklyTarget,
    thisWeekMovingMinTotal,
    recoveryBand,
    loadCaution,
  } = input;
  const chips: RunningProgressChip[] = [];

  if (thisWeekRun.sessions === 0) {
    chips.push({
      label: thisWeekWalk.sessions > 0 ? 'Walk only this week' : 'No runs yet',
      tone: 'neutral',
    });
  } else if (weeklyTarget.minutesRemaining <= 0 && thisWeekMovingMinTotal > 0) {
    chips.push({ label: 'Cardio goal met', tone: 'good' });
  } else if (weeklyTarget.minutesRemaining <= weeklyTarget.minutesGoal * 0.35) {
    chips.push({ label: 'On track', tone: 'good' });
  } else {
    chips.push({ label: `${weeklyTarget.minutesRemaining} min to goal`, tone: 'warn' });
  }

  if (lastWeekRun.distanceKm > 0 && wowRun.volumeChangePct != null && Math.abs(wowRun.volumeChangePct) >= 8) {
    const up = wowRun.volumeChangePct > 0;
    const big = Math.abs(wowRun.volumeChangePct) >= 15;
    chips.push({
      label: up ? `↑${wowRun.volumeChangePct}% run vol` : `↓${Math.abs(wowRun.volumeChangePct)}% run vol`,
      tone: up && loadCaution ? 'caution' : up && big ? 'good' : 'neutral',
    });
  } else if (thisWeekRun.sessions > 0 && lastWeekRun.distanceKm > 0) {
    chips.push({ label: 'Run volume steady', tone: 'neutral' });
  }

  const volSimilar =
    lastWeekRun.distanceKm === 0 || wowRun.volumeChangePct == null || Math.abs(wowRun.volumeChangePct) <= 10;
  if (
    volSimilar &&
    wowRun.avgPaceDeltaSec != null &&
    thisWeekRun.avgPaceMinPerKm != null &&
    lastWeekRun.avgPaceMinPerKm != null
  ) {
    if (wowRun.avgPaceDeltaSec < -5) {
      chips.push({ label: 'Pace improving', tone: 'good' });
    } else if (wowRun.avgPaceDeltaSec > 5) {
      chips.push({ label: 'Hold pace', tone: 'warn' });
    }
  }

  if (recoveryBand === 'good') chips.push({ label: 'Recovery green', tone: 'good' });
  else if (recoveryBand === 'moderate') chips.push({ label: 'Recovery moderate', tone: 'warn' });
  else if (recoveryBand === 'poor') chips.push({ label: 'Recovery low', tone: 'caution' });

  if (loadCaution) chips.push({ label: 'Load spike', tone: 'caution' });

  return chips;
}

function formatPaceInsight(paceMinPerKm: number): string {
  const min = Math.floor(paceMinPerKm);
  const sec = Math.round((paceMinPerKm - min) * 60);
  return `${min}:${sec.toString().padStart(2, '0')}/km`;
}

export function sumRunStatsFromWeeks(weeks: RunningWeekBucket[]): RunningModalityStats {
  let sessions = 0;
  let distanceKm = 0;
  let movingMin = 0;
  for (const w of weeks) {
    sessions += w.run.sessions;
    distanceKm += w.run.distanceKm;
    movingMin += w.run.movingMin;
  }
  return {
    sessions,
    distanceKm: round1(distanceKm),
    movingMin,
    avgPaceMinPerKm: distanceKm > 0 && movingMin > 0 ? round1(movingMin / distanceKm) : null,
  };
}

export function avgPerWeekRunStats(weeks: RunningWeekBucket[]): RunningModalityStats {
  if (!weeks.length) return emptyModalityStats();
  const n = weeks.length;
  const totals = sumRunStatsFromWeeks(weeks);
  return {
    sessions: Math.round((totals.sessions / n) * 10) / 10,
    distanceKm: round1(totals.distanceKm / n),
    movingMin: Math.round(totals.movingMin / n),
    avgPaceMinPerKm:
      totals.distanceKm > 0 && totals.movingMin > 0 ? round1(totals.movingMin / totals.distanceKm) : null,
  };
}

export function pickRollingWeeks(
  weeklyVolume: RunningWeekBucket[],
  currentWeekStart: string,
  count = 4
): RunningWeekBucket[] {
  const sorted = [...weeklyVolume].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const idx = sorted.findIndex((w) => w.weekStart === currentWeekStart);
  const endIdx = idx >= 0 ? idx + 1 : sorted.length;
  return sorted.slice(Math.max(0, endIdx - count), endIdx);
}

export function describeFourWeekVolumeTrend(
  weeks: RunningWeekBucket[]
): 'rising' | 'falling' | 'steady' | 'mixed' {
  if (weeks.length < 3) return 'steady';
  const dists = weeks.map((w) => w.run.distanceKm);
  let ups = 0;
  let downs = 0;
  for (let i = 1; i < dists.length; i++) {
    const delta = dists[i] - dists[i - 1];
    if (delta > 0.5) ups++;
    else if (delta < -0.5) downs++;
  }
  if (ups >= 2 && downs === 0) return 'rising';
  if (downs >= 2 && ups === 0) return 'falling';
  if (ups === 0 && downs === 0) return 'steady';
  return 'mixed';
}

function formatFourWeekDistanceTrail(weeks: RunningWeekBucket[]): string {
  return weeks.map((w) => (w.run.distanceKm > 0 ? String(w.run.distanceKm) : '0')).join(' → ');
}

export function buildWeeklyRunningInsights(input: {
  thisWeekRun: RunningModalityStats;
  thisWeekWalk: RunningModalityStats;
  lastWeekRun: RunningModalityStats;
  wowRun: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  thisWeekMovingMinTotal: number;
  fourWeekAvgDistanceKm: number | null;
  weeklyVolume: RunningWeekBucket[];
  currentWeekStart: string;
  recoveryBand?: string | null;
  loadCaution?: boolean;
}): RunningInsight[] {
  const {
    thisWeekWalk,
    lastWeekRun,
    wowRun,
    weeklyTarget,
    thisWeekMovingMinTotal,
    weeklyVolume,
    currentWeekStart,
    recoveryBand,
    loadCaution,
  } = input;

  const rolling4 = pickRollingWeeks(weeklyVolume, currentWeekStart, 4);
  const prior3 = rolling4.slice(0, -1);
  const thisWeekRun = rolling4[rolling4.length - 1]?.run ?? input.thisWeekRun;
  const prior3Avg = avgPerWeekRunStats(prior3);
  const prior3Aggregate = sumRunStatsFromWeeks(prior3);
  const rolling4Avg = avgPerWeekRunStats(rolling4);
  const trend = describeFourWeekVolumeTrend(rolling4);
  const trail = formatFourWeekDistanceTrail(rolling4);
  const weeksWithRuns = rolling4.filter((w) => w.run.sessions > 0).length;

  const vs3wkPct =
    prior3Avg.distanceKm > 0
      ? Math.round(((thisWeekRun.distanceKm - prior3Avg.distanceKm) / prior3Avg.distanceKm) * 100)
      : null;

  const insights: RunningInsight[] = [];

  if (thisWeekRun.sessions === 0) {
    const priorKm = round1(prior3Aggregate.distanceKm);
    insights.push({
      category: 'distance',
      title: 'Run volume',
      metric:
        prior3.length > 0 && priorKm > 0
          ? `No runs yet · prior 3 wk ${priorKm} km total`
          : thisWeekWalk.sessions > 0
            ? `${thisWeekWalk.distanceKm} km walking this week`
            : 'No runs this week',
      body:
        prior3.length >= 2 && weeksWithRuns >= 2
          ? `You ran ${weeksWithRuns} of the last ${rolling4.length} weeks. This week is a gap. One easy run keeps the aerobic base you built (${trail} km over 4 wk).`
          : thisWeekWalk.sessions > 0
            ? 'Walking still counts toward movement and recovery. Adding 1-2 easy runs rebuilds run-specific fitness and bone strength.'
            : 'Consistent weekly running is the strongest lever for fitness. Even short easy runs twice a week improve heart health and set up faster paces later.',
      tone: 'neutral',
    });
  } else if (prior3Avg.distanceKm > 0 && vs3wkPct != null) {
    const sign = thisWeekRun.distanceKm - prior3Avg.distanceKm;
    const signLabel = sign > 0 ? '+' : '';
    if (vs3wkPct > 15) {
      insights.push({
        category: 'distance',
        title: 'Run volume',
        metric: `${thisWeekRun.distanceKm} km · ${signLabel}${round1(sign)} km vs 3-wk avg (${prior3Avg.distanceKm} km/wk)`,
        body:
          trend === 'rising'
            ? `Distance is climbing over 4 weeks (${trail} km). That builds endurance. Keep most miles easy so the trend stays sustainable and joints adapt.`
            : loadCaution
              ? 'This week is well above your recent 3-week average. Pair the jump with sleep and easy days so tendons keep up with the extra load.'
              : 'A strong week above your recent baseline expands aerobic capacity, the foundation for endurance and metabolic health.',
        tone: loadCaution ? 'caution' : 'positive',
      });
    } else if (vs3wkPct < -15) {
      insights.push({
        category: 'distance',
        title: 'Run volume',
        metric: `${thisWeekRun.distanceKm} km · ${vs3wkPct}% vs 3-wk avg (${prior3Avg.distanceKm} km/wk)`,
        body:
          trend === 'falling'
            ? `Volume has tapered over 4 weeks (${trail} km). A planned down week aids recovery. Aim to stabilise before ramping again.`
            : 'A lighter week vs your 3-week average can absorb fatigue. Use extra recovery for sleep and mobility. Adaptation often happens on easier weeks.',
        tone: 'neutral',
      });
    } else {
      insights.push({
        category: 'distance',
        title: 'Run volume',
        metric: `${thisWeekRun.distanceKm} km · in line with 3-wk avg (${prior3Avg.distanceKm} km/wk)`,
        body: `Four-week pattern: ${trail} km (${trend}). Steady weeks consolidate fitness. Consistency beats erratic spikes for health and race prep.`,
        tone: 'positive',
      });
    }
  } else if (lastWeekRun.distanceKm > 0 && wowRun.volumeChangePct != null) {
    const pct = wowRun.volumeChangePct;
    const delta = wowRun.distanceKmDelta;
    const sign = delta > 0 ? '+' : '';
    insights.push({
      category: 'distance',
      title: 'Run volume',
      metric: `${thisWeekRun.distanceKm} km · ${sign}${delta} km vs last week`,
      body: 'Limited prior-week history. Comparing to last week only. Keep logging to unlock fuller 4-week trend insights.',
      tone: Math.abs(pct) > 20 ? (loadCaution ? 'caution' : 'neutral') : 'positive',
    });
  } else {
    insights.push({
      category: 'distance',
      title: 'Run volume',
      metric: `${thisWeekRun.distanceKm} km this week`,
      body: 'Building your 4-week history. Each week of data unlocks richer trend insights on volume and health impact.',
      tone: 'positive',
    });
  }

  const prior3Pace = prior3Aggregate.avgPaceMinPerKm;
  const paceDeltaVs3wkSec =
    thisWeekRun.avgPaceMinPerKm != null && prior3Pace != null
      ? Math.round((thisWeekRun.avgPaceMinPerKm - prior3Pace) * 60)
      : null;
  const volSimilar3wk =
    prior3Avg.distanceKm === 0 || vs3wkPct == null || Math.abs(vs3wkPct) <= 12;

  if (thisWeekRun.avgPaceMinPerKm != null && prior3Pace != null && paceDeltaVs3wkSec != null && prior3.length >= 2) {
    if (paceDeltaVs3wkSec < -5 && volSimilar3wk) {
      insights.push({
        category: 'pace',
        title: 'Average pace',
        metric: `${Math.round(-paceDeltaVs3wkSec)}s/km faster than prior 3 weeks`,
        body: `This week's pace beats your recent 3-week baseline (${formatPaceInsight(prior3Pace)}). At similar volume, that signals better running economy and aerobic efficiency.`,
        tone: 'positive',
      });
    } else if (paceDeltaVs3wkSec > 5 && volSimilar3wk) {
      insights.push({
        category: 'pace',
        title: 'Average pace',
        metric: `${Math.round(paceDeltaVs3wkSec)}s/km slower than prior 3 weeks`,
        body: 'Slower than your 3-week average may reflect fatigue, terrain, or more easy miles. Still valuable for heart health and base building.',
        tone: recoveryBand === 'poor' ? 'caution' : 'neutral',
      });
    } else {
      insights.push({
        category: 'pace',
        title: 'Average pace',
        metric: `${formatPaceInsight(thisWeekRun.avgPaceMinPerKm)} · 3-wk avg ${formatPaceInsight(prior3Pace)}`,
        body: `Pace is holding near your recent norm across ${prior3.length + 1} weeks. Watch for faster splits as ${rolling4Avg.distanceKm} km/wk average volume compounds.`,
        tone: 'neutral',
      });
    }
  } else if (
    thisWeekRun.avgPaceMinPerKm != null &&
    lastWeekRun.avgPaceMinPerKm != null &&
    wowRun.avgPaceDeltaSec != null
  ) {
    const sec = wowRun.avgPaceDeltaSec;
    const volSimilar =
      lastWeekRun.distanceKm === 0 || wowRun.volumeChangePct == null || Math.abs(wowRun.volumeChangePct) <= 10;
    if (sec < -5 && volSimilar) {
      insights.push({
        category: 'pace',
        title: 'Average pace',
        metric: `${Math.round(-sec)}s/km faster than last week`,
        body: 'Faster than last week at similar volume. Early sign of improving fitness. More weeks of data will confirm the trend.',
        tone: 'positive',
      });
    } else {
      insights.push({
        category: 'pace',
        title: 'Average pace',
        metric: formatPaceInsight(thisWeekRun.avgPaceMinPerKm),
        body: 'Your average pace blends easy and hard efforts. Compare week-over-week as your 4-week window fills in.',
        tone: 'neutral',
      });
    }
  } else if (thisWeekRun.avgPaceMinPerKm != null) {
    insights.push({
      category: 'pace',
      title: 'Average pace',
      metric: formatPaceInsight(thisWeekRun.avgPaceMinPerKm),
      body: 'As fitness improves, the same effort tends to produce faster splits. Track this against your 3-week rolling average over time.',
      tone: 'neutral',
    });
  }

  const runMin = thisWeekRun.movingMin;
  const avg3wkMin = prior3Avg.movingMin;
  const cardioPct =
    weeklyTarget.minutesGoal > 0
      ? Math.round((thisWeekMovingMinTotal / weeklyTarget.minutesGoal) * 100)
      : null;

  if (weeklyTarget.minutesRemaining <= 0 && thisWeekMovingMinTotal > 0) {
    insights.push({
      category: 'time',
      title: 'Cardio time',
      metric: `${thisWeekMovingMinTotal} min this week · goal met`,
      body: `Over the last ${rolling4.length} weeks you averaged ~${rolling4Avg.movingMin} min/wk running. Sustained aerobic time lowers blood pressure and supports metabolic health.`,
      tone: 'positive',
    });
  } else if (runMin > 0) {
    const vs3wkMin =
      avg3wkMin > 0 ? Math.round(((runMin - avg3wkMin) / avg3wkMin) * 100) : null;
    insights.push({
      category: 'time',
      title: 'Cardio time',
      metric:
        avg3wkMin > 0 && vs3wkMin != null
          ? `${runMin} min · ${vs3wkMin > 0 ? '+' : ''}${vs3wkMin}% vs 3-wk run avg`
          : cardioPct != null
            ? `${runMin} min running (${cardioPct}% of weekly goal)`
            : `${runMin} min running`,
      body:
        weeklyTarget.minutesRemaining > 0
          ? `${weeklyTarget.minutesRemaining} min remain toward your weekly cardio target. Your 3-week run average is ~${avg3wkMin} min/wk. Short sessions still compound.`
          : `Time on feet over ${weeksWithRuns} of ${rolling4.length} recent weeks builds mitochondrial density and stroke volume.`,
      tone: weeklyTarget.minutesRemaining <= weeklyTarget.minutesGoal * 0.35 ? 'positive' : 'neutral',
    });
  }

  if (weeksWithRuns >= 3 && trend === 'rising' && recoveryBand === 'good') {
    insights.push({
      category: 'health',
      title: '4-week pattern',
      metric: `${weeksWithRuns}/4 weeks active · volume rising`,
      body: 'You are showing up consistently while gradually building load, the pattern most linked to durable fitness gains without burnout.',
      tone: 'positive',
    });
  } else if (loadCaution || recoveryBand === 'poor') {
    insights.push({
      category: 'health',
      title: 'Recovery & load',
      metric: loadCaution ? 'Above 3-wk avg + recovery flag' : 'Recovery needs attention',
      body: `Recent weeks: ${trail} km. When load outpaces recovery, injury risk rises. Hold or reduce volume until sleep and HRV rebound.`,
      tone: 'caution',
    });
  } else if (weeksWithRuns >= 3) {
    insights.push({
      category: 'health',
      title: 'Consistency',
      metric: `${weeksWithRuns} of last ${rolling4.length} weeks with runs`,
      body: `Four-week run average: ${rolling4Avg.distanceKm} km/wk. Regular frequency matters as much as any single long run for cardiovascular and mental health benefits.`,
      tone: 'positive',
    });
  } else {
    insights.push({
      category: 'health',
      title: 'Building habit',
      metric: `${weeksWithRuns} of last ${rolling4.length} weeks with runs`,
      body: 'Aim for 2-3 run weeks in a row. Frequency creates the habit loop that compounds into a healthier, faster you over months.',
      tone: 'neutral',
    });
  }

  return insights;
}

export function buildMonthlyRunningInsights(
  weeklyVolume: RunningWeekBucket[],
  currentWeekStart: string
): RunningInsight[] {
  const sorted = [...weeklyVolume].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  if (sorted.length < 2) {
    return [
      {
        category: 'health',
        title: 'Building history',
        metric: 'Need more weeks of data',
        body: 'Keep logging runs for a few more weeks. Monthly trends on distance, pace, and time will show how your training is shaping fitness and health.',
        tone: 'neutral',
      },
    ];
  }

  const currentIdx = sorted.findIndex((w) => w.weekStart === currentWeekStart);
  const endIdx = currentIdx >= 0 ? currentIdx + 1 : sorted.length;
  const recent4 = sorted.slice(Math.max(0, endIdx - 4), endIdx);
  const prior4 = sorted.slice(Math.max(0, endIdx - 8), Math.max(0, endIdx - 4));
  const recent = sumRunStatsFromWeeks(recent4);
  const prior = sumRunStatsFromWeeks(prior4);
  const wow = buildWeekOverWeekForModality(recent, prior);
  const insights: RunningInsight[] = [];

  if (recent.sessions === 0) {
    return [
      {
        category: 'distance',
        title: 'Monthly volume',
        metric: 'No runs in the last 4 weeks',
        body: 'A month without runs is a clean slate. Two to three short easy runs per week rebuild aerobic base safely and restore the cardiovascular benefits of regular movement.',
        tone: 'neutral',
      },
    ];
  }

  if (prior.sessions > 0 && prior.distanceKm > 0) {
    const pct = wow.volumeChangePct;
    if (pct != null && pct > 10) {
      insights.push({
        category: 'distance',
        title: 'Monthly volume',
        metric: `${recent.distanceKm} km · +${pct}% vs prior 4 weeks`,
        body: 'A month-over-month volume increase builds endurance capacity. Keep most miles easy so the extra distance strengthens your heart and muscles without excessive strain.',
        tone: pct > 25 ? 'caution' : 'positive',
      });
    } else if (pct != null && pct < -10) {
      insights.push({
        category: 'distance',
        title: 'Monthly volume',
        metric: `${recent.distanceKm} km · ${pct}% vs prior 4 weeks`,
        body: 'Lower monthly volume may reflect a recovery block, travel, or life stress. Health markers often rebound quickly when you return to a steady 3-4 runs per week.',
        tone: 'neutral',
      });
    } else {
      insights.push({
        category: 'distance',
        title: 'Monthly volume',
        metric: `${recent.distanceKm} km over ${recent4.length} weeks`,
        body: 'Stable monthly mileage is the hallmark of durable runners. It reduces overuse injury risk while maintaining the aerobic fitness that protects metabolic and heart health.',
        tone: 'positive',
      });
    }
  } else {
    insights.push({
      category: 'distance',
      title: 'Monthly volume',
      metric: `${recent.distanceKm} km · ${recent.sessions} runs`,
      body: 'Your recent month establishes a baseline. Repeating similar volume for 4-6 weeks lets your body adapt before adding distance or intensity.',
      tone: 'positive',
    });
  }

  if (recent.avgPaceMinPerKm != null && prior.avgPaceMinPerKm != null && wow.avgPaceDeltaSec != null) {
    const sec = wow.avgPaceDeltaSec;
    const volSimilar = prior.distanceKm === 0 || wow.volumeChangePct == null || Math.abs(wow.volumeChangePct) <= 12;
    if (sec < -8 && volSimilar) {
      insights.push({
        category: 'pace',
        title: 'Monthly pace trend',
        metric: `${Math.round(-sec)}s/km faster over the month`,
        body: 'Month-level pace improvement at steady volume reflects real aerobic gains. Your body is delivering more oxygen per stride with less effort.',
        tone: 'positive',
      });
    } else if (sec > 8 && volSimilar) {
      insights.push({
        category: 'pace',
        title: 'Monthly pace trend',
        metric: `${Math.round(sec)}s/km slower over the month`,
        body: 'Slower monthly averages can mean more easy miles (a good thing) or accumulated fatigue. Easy pace still drives the health benefits of aerobic exercise.',
        tone: 'neutral',
      });
    } else {
      insights.push({
        category: 'pace',
        title: 'Monthly pace trend',
        metric: formatPaceInsight(recent.avgPaceMinPerKm),
        body: 'Monthly pace averages smooth out day-to-day noise. Watch this number alongside volume. Fitness often improves when pace holds while distance climbs.',
        tone: 'neutral',
      });
    }
  } else if (recent.avgPaceMinPerKm != null) {
    insights.push({
      category: 'pace',
      title: 'Monthly pace trend',
      metric: formatPaceInsight(recent.avgPaceMinPerKm),
      body: 'Tracking pace month over month reveals efficiency gains that single workouts hide. Faster splits at the same effort level are a sign of a healthier, stronger engine.',
      tone: 'neutral',
    });
  }

  const avgWeeklyMin = recent.movingMin > 0 ? Math.round(recent.movingMin / Math.max(1, recent4.length)) : 0;
  insights.push({
    category: 'time',
    title: 'Monthly time on feet',
    metric: `${recent.movingMin} min total · ~${avgWeeklyMin} min/wk`,
    body: 'WHO guidelines recommend 150+ minutes of moderate aerobic activity per week. Your monthly running minutes directly contribute to lower blood pressure, better sleep, and improved mood.',
    tone: avgWeeklyMin >= 120 ? 'positive' : 'neutral',
  });

  const freq = recent.sessions / Math.max(1, recent4.length);
  insights.push({
    category: 'health',
    title: 'Training pattern',
    metric: `${recent.sessions} runs · ~${freq.toFixed(1)}/week`,
    body:
      freq >= 3
        ? 'Three or more runs per week is a strong pattern for cardiovascular fitness and weight management. Spacing efforts allows recovery between sessions.'
        : 'Increasing to 2-3 runs per week creates a sustainable habit loop. Frequency matters as much as any single long run for long-term health outcomes.',
    tone: freq >= 2.5 ? 'positive' : 'neutral',
  });

  return insights;
}

export function buildRunningInsights(input: {
  thisWeekRun: RunningModalityStats;
  thisWeekWalk: RunningModalityStats;
  lastWeekRun: RunningModalityStats;
  wowRun: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  thisWeekMovingMinTotal: number;
  fourWeekAvgDistanceKm: number | null;
  weeklyVolume: RunningWeekBucket[];
  currentWeekStart: string;
  recoveryBand?: string | null;
  loadCaution?: boolean;
}): RunningInsightsBundle {
  return {
    weekly: buildWeeklyRunningInsights(input),
    monthly: buildMonthlyRunningInsights(input.weeklyVolume, input.currentWeekStart),
    weeklyNarrative: null,
    monthlyNarrative: null,
  };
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
        ? 'You already ran today. Prioritize recovery after this week’s load.'
        : 'Recovery and load suggest holding off hard running today.',
      prefill: 'Should I back off running this week given my volume jump and recovery?',
    };
  }

  if (readiness === 'cap' || recoveryBand === 'moderate') {
    return {
      kind: 'easy',
      label: 'Easy run',
      detail: '30-45 min conversational pace. No intervals.',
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
    buckets.set(start, {
      weekStart: start,
      run: emptyModalityStats(),
      walk: emptyModalityStats(),
      runs: 0,
      distanceKm: 0,
      movingMin: 0,
      elevationM: 0,
      distanceDeltaKm: null,
      activities: [],
    });
  }

  const byWeek = new Map<string, CardioSession[]>();
  for (const r of runs) {
    const start = weekStartMonday(r.date);
    if (!buckets.has(start)) continue;
    const list = byWeek.get(start) ?? [];
    list.push(r);
    byWeek.set(start, list);
  }

  for (const [start, weekRuns] of byWeek) {
    const bucket = buckets.get(start);
    if (!bucket) continue;
    bucket.run = aggregateModalityStats(weekRuns, 'run');
    bucket.walk = aggregateModalityStats(weekRuns, 'walk');
    bucket.runs = weekRuns.length;
    bucket.distanceKm = round1(bucket.run.distanceKm + bucket.walk.distanceKm);
    bucket.movingMin = bucket.run.movingMin + bucket.walk.movingMin;
    bucket.elevationM = weekRuns.reduce((s, r) => s + (r.elevationM ?? 0), 0);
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

export function attachWeekActivities(
  buckets: RunningWeekBucket[],
  runs: RunningDashboardRun[],
): RunningWeekBucket[] {
  const byWeek = new Map<string, RunningDashboardRun[]>();
  for (const r of runs) {
    const start = weekStartMonday(r.date);
    const list = byWeek.get(start) ?? [];
    list.push(r);
    byWeek.set(start, list);
  }
  return buckets.map((bucket) => ({
    ...bucket,
    activities: (byWeek.get(bucket.weekStart) ?? []).sort(
      (a, b) =>
        compareIsoDatesDesc(a.date, b.date) ||
        (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? ''),
    ),
  }));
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
    activityKind: classifyRunWalk(w.type),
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
    activityKind: classifyRunWalk(s.sport),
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
      startAt: null,
      startTimeLocal: w.startTimeLocal ?? null,
      distanceKm: w.distanceKm ?? null,
      zoneDurations: null,
      whoopId: null,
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
  partial: Pick<
    RunningDashboard,
    'connected' | 'stravaConnected' | 'whoopConnected' | 'hasRunData' | 'configured' | 'lastSyncAt' | 'rangeDays' | 'endDate' | 'coach'
  > & { minutesGoal: number; minutesGoalNote: string }
): RunningDashboard {
  const emptyPeriod = aggregateRunningStats([]);
  const emptyWow = buildWeekOverWeek(emptyPeriod, emptyPeriod);
  const weeklyVolume = buildWeeklyRunningVolume([], 8, partial.endDate);
  const weekStart = weekStartMonday(partial.endDate);
  const minutesGoal = partial.minutesGoal;
  const distanceKmGoal = weeklyDistanceTarget(weeklyVolume, weekStart);
  const minutesGoalNote = partial.minutesGoalNote;

  return {
    ...partial,
    period: emptyPeriod,
    thisWeek: emptyPeriod,
    lastWeek: emptyPeriod,
    thisWeekModalities: { run: emptyModalityStats(), walk: emptyModalityStats() },
    lastWeekModalities: { run: emptyModalityStats(), walk: emptyModalityStats() },
    weekOverWeek: emptyWow,
    weekOverWeekRun: emptyWow,
    weekOverWeekWalk: emptyWow,
    weeklyTarget: {
      minutesGoal,
      distanceKmGoal,
      minutesRemaining: minutesGoal,
      distanceKmRemaining: distanceKmGoal,
      minutesGoalNote,
      distanceKmGoalNote: distanceKmGoal != null ? 'Your 4-week run average' : null,
    },
    progressInsight: 'Connect Strava or WHOOP to track running progression',
    progressChips: [],
    insights: buildRunningInsights({
      thisWeekRun: emptyModalityStats(),
      thisWeekWalk: emptyModalityStats(),
      lastWeekRun: emptyModalityStats(),
      wowRun: emptyWow,
      weeklyTarget: {
        minutesGoal,
        distanceKmGoal,
        minutesRemaining: minutesGoal,
        distanceKmRemaining: distanceKmGoal,
        minutesGoalNote,
        distanceKmGoalNote: distanceKmGoal != null ? 'Your 4-week run average' : null,
      },
      thisWeekMovingMinTotal: 0,
      fourWeekAvgDistanceKm: null,
      weeklyVolume,
      currentWeekStart: weekStart,
      recoveryBand: partial.coach?.recoveryBand,
      loadCaution: false,
    }),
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
  rangeDays = 90,
  options?: { narratives?: boolean; stravaTotals?: boolean }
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
  const minutesGoalNote = weeklyCardioGoalNote(sports);
  const weekStart = weekStartMonday(endDate);
  const lastWeekStart = dateDaysAgo(weekStart, 7);

  const coach: RunningCoachContext | null = athleteCtx
    ? {
        recoveryBand: athleteCtx.recommendationInput.recoveryBand,
        readiness: athleteCtx.recommendation.readiness,
        whoopRecoveryPct: coerceNum(athleteCtx.recommendationInput.whoopRecoveryPct),
        strainToday: coerceNum(athleteCtx.recommendationInput.whoopStrainToday),
        caloriesRemaining: athleteCtx.recommendation.signals.caloriesRemaining,
        proteinRemaining: athleteCtx.recommendation.signals.proteinRemaining,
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
      ? listStravaRunsCached(userId, fetchDays).catch(() => [] as CardioSession[])
      : Promise.resolve([] as CardioSession[]),
    whoopStatus.connected
      ? listWhoopRuns(userId, fetchStart, endDate).catch(() => [] as RunningDashboardRun[])
      : Promise.resolve([] as RunningDashboardRun[]),
    stravaStatus.connected && options?.stravaTotals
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
      minutesGoal,
      minutesGoalNote,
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
  const thisWeekModalities = {
    run: aggregateModalityStats(thisWeekRuns, 'run'),
    walk: aggregateModalityStats(thisWeekRuns, 'walk'),
  };
  const lastWeekModalities = {
    run: aggregateModalityStats(lastWeekRuns, 'run'),
    walk: aggregateModalityStats(lastWeekRuns, 'walk'),
  };
  const wow = buildWeekOverWeek(thisWeek, lastWeek);
  const wowRun = buildWeekOverWeekForModality(thisWeekModalities.run, lastWeekModalities.run);
  const wowWalk = buildWeekOverWeekForModality(thisWeekModalities.walk, lastWeekModalities.walk);
  const weeklyVolume = buildWeeklyRunningVolume(volumeRuns, 8, endDate);
  const distanceKmGoal = weeklyDistanceTarget(weeklyVolume, weekStart);
  const fourWeekAvg = fourWeekAvgDistance(weeklyVolume, weekStart);

  const weeklyTarget: RunningWeeklyTarget = {
    minutesGoal,
    distanceKmGoal,
    minutesRemaining: Math.max(0, minutesGoal - thisWeek.movingMin),
    distanceKmRemaining:
      distanceKmGoal != null ? Math.max(0, round1(distanceKmGoal - thisWeekModalities.run.distanceKm)) : null,
    minutesGoalNote,
    distanceKmGoalNote: distanceKmGoal != null ? 'Your 4-week run average' : null,
  };

  if (coach) {
    coach.weeklyCardioMinutes = thisWeek.movingMin;
    coach.loadCaution = (wowRun.volumeChangePct ?? 0) > 20 && coach.recoveryBand === 'poor';
    if (athleteCtx) {
      coach.nextAction = buildNextRunAction({
        readiness: athleteCtx.recommendation.readiness,
        loadCaution: coach.loadCaution,
        recoveryBand: coach.recoveryBand,
        weeklyTarget,
        ranToday: thisWeekRuns.some(
          (r) => r.date === endDate && classifyRunWalk(r.sport) === 'run'
        ),
      });
    }
  }

  const progressInsight = buildProgressInsight({
    thisWeekRun: thisWeekModalities.run,
    thisWeekWalk: thisWeekModalities.walk,
    lastWeekRun: lastWeekModalities.run,
    wowRun,
    weeklyTarget,
    fourWeekAvgDistanceKm: fourWeekAvg,
    recoveryBand: coach?.recoveryBand,
    thisWeekMovingMinTotal: thisWeek.movingMin,
  });

  const progressChips = buildProgressChips({
    thisWeekRun: thisWeekModalities.run,
    thisWeekWalk: thisWeekModalities.walk,
    lastWeekRun: lastWeekModalities.run,
    wowRun,
    weeklyTarget,
    thisWeekMovingMinTotal: thisWeek.movingMin,
    recoveryBand: coach?.recoveryBand,
    loadCaution: coach?.loadCaution,
  });

  const insightsBase = buildRunningInsights({
    thisWeekRun: thisWeekModalities.run,
    thisWeekWalk: thisWeekModalities.walk,
    lastWeekRun: lastWeekModalities.run,
    wowRun,
    weeklyTarget,
    thisWeekMovingMinTotal: thisWeek.movingMin,
    fourWeekAvgDistanceKm: fourWeekAvg,
    weeklyVolume,
    currentWeekStart: weekStart,
    recoveryBand: coach?.recoveryBand,
    loadCaution: coach?.loadCaution,
  });

  const insights = hasRunData && options?.narratives
    ? await (async () => {
        const { attachRunningInsightNarratives } = await import('./running-insights-llm');
        return attachRunningInsightNarratives(userId, endDate, insightsBase, {
          weeklyVolume,
          currentWeekStart: weekStart,
          thisWeekRun: thisWeekModalities.run,
          thisWeekWalk: thisWeekModalities.walk,
          lastWeekRun: lastWeekModalities.run,
          wowRun,
          weeklyTarget,
          thisWeekMovingMinTotal: thisWeek.movingMin,
          fourWeekAvgDistanceKm: fourWeekAvg,
          recoveryBand: coach?.recoveryBand,
          loadCaution: coach?.loadCaution,
          readiness: coach?.readiness ?? null,
        });
      })()
    : {
        ...insightsBase,
        weeklyNarrative: buildDeterministicRunningNarrative('weekly', insightsBase.weekly),
        monthlyNarrative: buildDeterministicRunningNarrative('monthly', insightsBase.monthly),
      };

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
    thisWeekModalities,
    lastWeekModalities,
    weekOverWeek: wow,
    weekOverWeekRun: wowRun,
    weekOverWeekWalk: wowWalk,
    weeklyTarget,
    progressInsight,
    progressChips,
    insights,
    fourWeekAvgDistanceKm: fourWeekAvg,
    coach,
    prs,
    weeklyVolume: attachWeekActivities(weeklyVolume, volumeRuns),
    stravaTotals,
    runs: periodRuns,
  };
}
