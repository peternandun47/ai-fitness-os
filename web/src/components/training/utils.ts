import type { TrainingActivityDetail } from '../../lib/api';
import { formatLabelFromKey, parseLocalTimeFragment, titleCaseWords, underscoreToSpace } from '../../lib/string-utils';

export function todayIso(): string {
  return localCalendarDate(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return localCalendarDate(d);
}

function localCalendarDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayNum = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayNum}`;
}

export function formatDateLong(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDayLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  const today = todayIso();
  const yesterday = addDays(today, -1);
  if (iso === today) return 'Today';
  if (iso === yesterday) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatWeekday(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
}

const WEEKDAY_TONE_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** CSS class for per-weekday color in weekly strength / activity grids. */
export function weeklyDayToneClass(isoDate: string): string {
  const day = new Date(isoDate + 'T12:00:00').getDay();
  return `trn-weekly-day-${WEEKDAY_TONE_NAMES[day]}`;
}

export function formatDayNum(iso: string): string {
  return new Date(iso + 'T12:00:00').getDate().toString();
}

export function formatPace(paceMinPerKm: number): string {
  const mins = Math.floor(paceMinPerKm);
  const secs = Math.round((paceMinPerKm - mins) * 60);
  return `${mins}:${secs.toString().padStart(2, '0')}/km`;
}

export function formatActivityTime(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const s = raw.trim();
  if (s.includes('T')) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    }
    const fragment = parseLocalTimeFragment(s);
    if (fragment) return fragment;
  }
  return parseLocalTimeFragment(s);
}

export function parseHour(raw: string | null | undefined): number | null {
  if (!raw?.trim()) return null;
  const s = raw.trim();
  if (s.includes('T')) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.getHours();
    const fragment = parseLocalTimeFragment(s);
    if (fragment) return Number(fragment.split(':')[0]);
  }
  const fragment = parseLocalTimeFragment(s);
  if (fragment) return Number(fragment.split(':')[0]);
  return null;
}

export type TimeBucket = 'Morning' | 'Afternoon' | 'Evening' | 'Unscheduled';

export function timeBucket(activity: TrainingActivityDetail): TimeBucket {
  const raw =
    activity.startTime ??
    activity.cardio?.startTimeLocal ??
    activity.whoop?.startTimeLocal ??
    activity.workout?.startedAt;
  const hour = parseHour(raw);
  if (hour == null) return 'Unscheduled';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

export function activityStats(activity: TrainingActivityDetail) {
  const duration =
    activity.whoop?.durationMin ??
    activity.cardio?.durationMin ??
    activity.workout?.durationMin ??
    null;
  const strain = activity.whoop?.strain ?? null;
  const hr = activity.cardio?.avgHr ?? activity.whoop?.avgHr ?? null;
  const kcal = activity.cardio?.calories ?? activity.whoop?.calories ?? null;
  const distance = activity.cardio?.distanceKm ?? activity.whoop?.distanceKm ?? null;
  const time =
    formatActivityTime(activity.startTime) ??
    formatActivityTime(activity.cardio?.startTimeLocal) ??
    formatActivityTime(activity.whoop?.startTimeLocal) ??
    formatActivityTime(activity.workout?.startedAt);
  return { duration, strain, hr, kcal, distance, time };
}

export function formatExerciseDisplayName(name: string, _canonicalId?: string | null): string {
  return formatLabelFromKey(name);
}

export function capitalizeWords(s: string): string {
  return titleCaseWords(underscoreToSpace(s));
}

export function formatDayType(dayType: string): string {
  return titleCaseWords(underscoreToSpace(dayType));
}

export function recoveryBand(pct: number): string {
  if (pct >= 67) return 'good';
  if (pct >= 34) return 'moderate';
  return 'poor';
}

export function sourceLabel(source: TrainingActivityDetail['sources'][number]): string {
  if (source === 'logged') return 'Logged';
  if (source === 'whoop') return 'WHOOP';
  return 'Strava';
}

export function groupActivitiesByTime(activities: TrainingActivityDetail[]) {
  const order: TimeBucket[] = ['Morning', 'Afternoon', 'Evening', 'Unscheduled'];
  const groups = new Map<TimeBucket, TrainingActivityDetail[]>();
  for (const b of order) groups.set(b, []);
  for (const a of activities) {
    groups.get(timeBucket(a))!.push(a);
  }
  return order
    .map((label) => ({ label, items: groups.get(label)! }))
    .filter((g) => g.items.length > 0);
}
