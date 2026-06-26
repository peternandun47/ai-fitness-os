import type { NutritionHistoryDay } from '../../lib/api';
import { addDays, todayIso } from '../training/utils';

export interface NutritionWeekBucket {
  weekStart: string;
  totalCalories: number;
  totalProtein: number;
  totalFat: number;
  totalCarbs: number;
  totalFiber: number;
  daysLogged: number;
  proteinHitDays: number;
  proteinHitRate: number;
  avgCalories: number | null;
  avgProtein: number | null;
  calorieDelta: number | null;
  days: NutritionHistoryDay[];
}

export function weekStartMonday(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function bucketFromDays(weekStart: string, days: NutritionHistoryDay[]): NutritionWeekBucket {
  const logged = days.filter((d) => d.mealCount > 0);
  const totalCalories = logged.reduce((s, d) => s + d.caloriesEaten, 0);
  const totalProtein = logged.reduce((s, d) => s + d.proteinEaten, 0);
  const totalFat = logged.reduce((s, d) => s + d.fatEaten, 0);
  const totalCarbs = logged.reduce((s, d) => s + d.carbsEaten, 0);
  const totalFiber = logged.reduce((s, d) => s + d.fiberEaten, 0);
  const proteinHitDays = logged.filter((d) => d.proteinHit).length;

  return {
    weekStart,
    totalCalories,
    totalProtein: round1(totalProtein),
    totalFat: round1(totalFat),
    totalCarbs: round1(totalCarbs),
    totalFiber: round1(totalFiber),
    daysLogged: logged.length,
    proteinHitDays,
    proteinHitRate: logged.length ? Math.round((proteinHitDays / logged.length) * 100) : 0,
    avgCalories: logged.length ? Math.round(totalCalories / logged.length) : null,
    avgProtein: logged.length ? round1(totalProtein / logged.length) : null,
    calorieDelta: null,
    days: [...days].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** Last N calendar weeks (Mon start), oldest → newest. */
export function buildNutritionWeekBuckets(
  days: NutritionHistoryDay[],
  weekCount = 8
): NutritionWeekBucket[] {
  const byWeek = new Map<string, NutritionHistoryDay[]>();
  for (const day of days) {
    const ws = weekStartMonday(day.date);
    const list = byWeek.get(ws) ?? [];
    list.push(day);
    byWeek.set(ws, list);
  }

  const currentWeek = weekStartMonday(todayIso());
  const buckets: NutritionWeekBucket[] = [];
  for (let i = weekCount - 1; i >= 0; i--) {
    const weekStart = addDays(currentWeek, -i * 7);
    buckets.push(bucketFromDays(weekStart, byWeek.get(weekStart) ?? []));
  }

  for (let i = 1; i < buckets.length; i++) {
    const prev = buckets[i - 1].totalCalories;
    const cur = buckets[i].totalCalories;
    if (prev > 0 && cur > 0) buckets[i].calorieDelta = cur - prev;
  }

  return buckets;
}

export function fourWeekAvgCalories(weeks: NutritionWeekBucket[]): number | null {
  const recent = weeks.slice(-4).filter((w) => w.totalCalories > 0);
  if (recent.length === 0) return null;
  return Math.round(recent.reduce((s, w) => s + w.totalCalories, 0) / recent.length);
}

/** ~8 calendar weeks for weekly chart + breakdown. */
export function nutritionDashboardHistoryRange(): { start: string; end: string } {
  const end = todayIso();
  return { start: addDays(end, -55), end };
}

/** Daily macro targets derived from calorie + protein budget (matches backend). */
export function dayMacroTargets(caloriesTarget: number, proteinTarget: number): {
  fatG: number;
  carbsG: number;
  fiberG: number;
} {
  const fatG = Math.round((caloriesTarget * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((caloriesTarget - proteinTarget * 4 - fatG * 9) / 4));
  const fiberG = Math.max(25, Math.round((caloriesTarget / 1000) * 14));
  return { fatG, carbsG, fiberG };
}

const WEEKDAY_TONE = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function nutritionDayToneClass(isoDate: string): string {
  const day = new Date(isoDate + 'T12:00:00').getDay();
  return `nut-weekly-day-${WEEKDAY_TONE[day]}`;
}

export function formatMacroG(n: number): string {
  if (n <= 0) return '—';
  return `${round1(n)}g`;
}
