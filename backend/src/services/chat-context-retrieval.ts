import { buildRunningDashboard, type RunningDashboard } from './running-dashboard';
import { getNutritionHistory, nutritionHistoryPresetDays } from './nutrition';
import type { NutritionHistoryResponse } from './nutrition';
import { buildTrainingHistory } from './training-dashboard';
import type { TrainingHistoryResponse } from './training-dashboard';
import { loadTodayProgressionNote } from './workout-progression';
import {
  formatExerciseHistoryForChat,
  getExerciseHistory,
  pickExerciseQueryForChat,
  summarizeExerciseProgression,
} from './exercise-history';
import {
  fetchTrainingDayChatBlock,
  formatRecentStrengthExactForChat,
} from './training-day-chat';

export type ContextSlice =
  | 'running'
  | 'nutrition_week'
  | 'nutrition_month'
  | 'training_history'
  | 'lift_progression'
  | 'exercise_history'
  | 'training_day';

const VALID_SLICES = new Set<ContextSlice>([
  'running',
  'nutrition_week',
  'nutrition_month',
  'training_history',
  'lift_progression',
  'exercise_history',
  'training_day',
]);

export interface FetchChatContextOpts {
  exerciseQuery?: string | null;
  trainingDate?: string | null;
  anchorDate?: string;
  userMessage?: string;
}

export function normalizeContextSlices(raw: unknown): ContextSlice[] {
  if (!Array.isArray(raw)) return [];
  const out: ContextSlice[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SLICES.has(item as ContextSlice) && !out.includes(item as ContextSlice)) {
      out.push(item as ContextSlice);
      if (out.length >= 5) break;
    }
  }
  return out;
}

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

export function formatRunningDashboardForChat(d: RunningDashboard): string {
  const lines = [
    `Running (${d.rangeDays}d through ${d.endDate})`,
    `This week: ${d.thisWeek.runs} runs · ${d.thisWeek.distanceKm.toFixed(1)} km · ${d.thisWeek.movingMin} min`,
    `Last week: ${d.lastWeek.runs} runs · ${d.lastWeek.distanceKm.toFixed(1)} km`,
    `WoW distance: ${d.weekOverWeek.distanceKmDelta >= 0 ? '+' : ''}${d.weekOverWeek.distanceKmDelta.toFixed(1)} km`,
    `4-week avg: ${d.fourWeekAvgDistanceKm != null ? `${d.fourWeekAvgDistanceKm.toFixed(1)} km/wk` : 'n/a'}`,
    `Insight: ${d.progressInsight}`,
  ];

  if (d.prs.bestPace) {
    lines.push(
      `PR pace: ${d.prs.bestPace.paceMinPerKm?.toFixed(2) ?? 'n/a'} min/km (${d.prs.bestPace.distanceKm.toFixed(1)} km on ${d.prs.bestPace.date})`
    );
  }
  if (d.prs.longestRun) {
    lines.push(`Longest run: ${d.prs.longestRun.distanceKm.toFixed(1)} km on ${d.prs.longestRun.date}`);
  }

  const recent = d.runs.slice(0, 6);
  if (recent.length) {
    lines.push('', 'Recent runs:');
    for (const r of recent) {
      const pace = r.avgPaceMinPerKm != null ? `${r.avgPaceMinPerKm.toFixed(2)} min/km` : 'n/a pace';
      lines.push(`  ${r.date}: ${(r.distanceKm ?? 0).toFixed(1)} km · ${r.durationMin} min · ${pace}`);
    }
  }

  return lines.join('\n');
}

export function formatNutritionHistoryForChat(h: NutritionHistoryResponse, label: string): string {
  const lines = [
    `Nutrition ${label} (${h.startDate} → ${h.endDate})`,
    `Logged ${h.summary.daysLogged}/${h.summary.daysInRange} days`,
    `Avg: ${h.summary.avgCaloriesEaten ?? 'n/a'} kcal · ${h.summary.avgProteinEaten ?? 'n/a'}g protein`,
    `Protein hit rate: ${h.summary.proteinHitRate}%`,
  ];

  const logged = h.days.filter((d) => d.mealCount > 0).slice(0, 10);
  if (logged.length) {
    lines.push('', 'Recent days:');
    for (const d of logged) {
      lines.push(
        `  ${d.date}: ${d.caloriesEaten}/${d.caloriesTarget} kcal · ${d.proteinEaten}/${d.proteinTarget}g protein`
      );
    }
  }

  return lines.join('\n');
}

export function formatTrainingHistoryForChat(h: TrainingHistoryResponse): string {
  const lines = [
    `Training history (${h.from} → ${h.to})`,
    `Activities: ${h.totals.activityCount} · Volume: ${h.totals.totalVolumeKg} kg · Cardio: ${h.totals.cardioMinutes} min`,
    `Avg strain: ${h.totals.avgStrain ?? 'n/a'}`,
  ];

  const active = h.days.filter((d) => d.activityCount > 0).slice(0, 10);
  if (active.length) {
    lines.push('', 'Recent days:');
    for (const d of active) {
      const parts = [`${d.activityCount} activities`];
      if (d.totalVolumeKg > 0) parts.push(`${d.totalVolumeKg} kg volume`);
      if (d.cardioMinutes > 0) parts.push(`${d.cardioMinutes} min cardio`);
      if (d.strain != null) parts.push(`strain ${d.strain}`);
      lines.push(`  ${d.date}: ${parts.join(' · ')}`);
    }
  }

  return lines.join('\n');
}

async function formatLiftProgressionForChat(userId: string, date: string): Promise<string> {
  const [note, exactDays] = await Promise.all([
    loadTodayProgressionNote(userId, date),
    formatRecentStrengthExactForChat(userId, date, 3),
  ]);

  const lines = [exactDays];
  if (note) {
    lines.push('', `Session volume note (today vs prior same type): ${note}`);
  }
  return lines.join('\n');
}

async function formatExerciseHistoryForChatSlice(
  userId: string,
  date: string,
  opts?: FetchChatContextOpts
): Promise<string> {
  const exerciseQuery = pickExerciseQueryForChat({
    triageQuery: opts?.exerciseQuery,
    userMessage: opts?.userMessage,
  });

  if (!exerciseQuery) {
    return 'No exercise identified — ask the athlete which lift they mean (e.g. leg press, squat, bench press).';
  }

  const history = await getExerciseHistory(userId, exerciseQuery, { beforeDate: date });
  const summary = summarizeExerciseProgression(history.sessions);
  return formatExerciseHistoryForChat(history, summary);
}

async function fetchSlice(
  userId: string,
  date: string,
  slice: ContextSlice,
  opts?: FetchChatContextOpts
): Promise<string | null> {
  switch (slice) {
    case 'running': {
      const d = await buildRunningDashboard(userId, date, 90);
      if (!d.hasRunData && !d.connected) return null;
      return formatRunningDashboardForChat(d);
    }
    case 'nutrition_week': {
      const range = nutritionHistoryPresetDays('7d');
      const h = await getNutritionHistory(userId, range.startDate, range.endDate);
      return formatNutritionHistoryForChat(h, 'last 7 days');
    }
    case 'nutrition_month': {
      const range = nutritionHistoryPresetDays('30d');
      const h = await getNutritionHistory(userId, range.startDate, range.endDate);
      return formatNutritionHistoryForChat(h, 'last 30 days');
    }
    case 'training_history': {
      const from = dateDaysAgo(date, 13);
      const h = await buildTrainingHistory(userId, date, { from, to: date });
      return formatTrainingHistoryForChat(h);
    }
    case 'lift_progression':
      return formatLiftProgressionForChat(userId, date);
    case 'exercise_history':
      return formatExerciseHistoryForChatSlice(userId, date, opts);
    case 'training_day':
      return fetchTrainingDayChatBlock(userId, {
        triageDate: opts?.trainingDate,
        anchorDate: opts?.anchorDate ?? date,
        userMessage: opts?.userMessage,
      });
    default:
      return null;
  }
}

/** Fetch and format question-specific context blocks in parallel. */
export async function fetchChatContextExtras(
  userId: string,
  date: string,
  slices: ContextSlice[],
  opts?: FetchChatContextOpts
): Promise<{ text: string; slices: ContextSlice[] }> {
  if (!slices.length) return { text: '', slices: [] };

  const results = await Promise.all(slices.map((slice) => fetchSlice(userId, date, slice, opts)));
  const blocks: string[] = [];
  const applied: ContextSlice[] = [];

  for (let i = 0; i < slices.length; i++) {
    const block = results[i];
    if (block) {
      blocks.push(`### ${slices[i]}\n${block}`);
      applied.push(slices[i]);
    }
  }

  if (!blocks.length) return { text: '', slices: [] };

  return {
    text: ['## Retrieved context (matched to this question)', ...blocks].join('\n\n'),
    slices: applied,
  };
}
