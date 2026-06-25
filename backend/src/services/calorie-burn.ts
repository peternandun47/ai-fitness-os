import { localDateInTimezone } from '../utils/dates';

export interface CalorieBurnActivity {
  id: string;
  title: string;
  caloriesKcal: number;
  sources: string[];
  durationMin: number | null;
  startTime: string | null;
}

export interface BurnProjection {
  /** Fraction of local calendar day elapsed (0–0.97). */
  dayProgress: number;
  baselineSoFarKcal: number;
  /** Non-activity burn extrapolated to 24h (before NEAT+TEF multiplier). */
  baselineExtrapolatedKcal: number;
  /** {@link baselineExtrapolatedKcal} × {@link NEAT_TEF_MULTIPLIER}. */
  baselineProjectedKcal: number;
  neatTefMultiplier: number;
  whoopSoFarKcal: number;
  activitiesTotalKcal: number;
}

export interface CalorieBurnSummary {
  whoopTotalKcal: number | null;
  whoopConnected: boolean;
  activities: CalorieBurnActivity[];
  activitiesTotalKcal: number;
  /** WHOOP total minus summed activity calories (resting + NEAT + untracked movement). */
  baselineKcal: number | null;
  /** Non-activity burn extrapolated to full 24h from elapsed day fraction. */
  projection: BurnProjection | null;
  activitiesWithoutCalories: number;
  note: string | null;
}

export function pickActivityCalories(
  whoopCalories: number | null | undefined,
  stravaCalories: number | null | undefined
): number | null {
  if (whoopCalories != null && whoopCalories > 0) return Math.round(whoopCalories);
  if (stravaCalories != null && stravaCalories > 0) return Math.round(stravaCalories);
  return null;
}

const MAX_DAY_PROGRESS = 0.97;
/** Minimum divisor when extrapolating — avoids divide-by-zero, not a fake "hours elapsed". */
const EXTRAPOLATION_MIN_PROGRESS = 0.04;

/** Resting extrapolation × this factor for non-exercise activity + thermic effect of food. */
export const NEAT_TEF_MULTIPLIER = 1.2;

/** Plausible passive burn rate used to clamp workout kcal mixed into WHOOP baseline. */
const MAX_PASSIVE_KCAL_PER_HOUR = 130;
const MAX_PASSIVE_KCAL_PER_DAY = MAX_PASSIVE_KCAL_PER_HOUR * 24;

/** Fraction of local calendar day elapsed (0–1). */
export function actualDayProgressFraction(now: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const elapsedMin = hour * 60 + minute;
  return Math.min(1, Math.max(0, elapsedMin / (24 * 60)));
}

/** Elapsed fraction of a log date in the athlete's timezone (for burn extrapolation). */
export function dayProgressForLogDate(
  logDateIso: string,
  now: Date = new Date(),
  timezone = 'UTC'
): number {
  const today = localDateInTimezone(now, timezone);
  if (logDateIso < today) return 1;
  if (logDateIso > today) return EXTRAPOLATION_MIN_PROGRESS;
  return Math.min(MAX_DAY_PROGRESS, actualDayProgressFraction(now, timezone));
}

/**
 * WHOOP open cycles can keep yesterday's cumulative burn on today's calendar row
 * until the next sync/sleep. Skip baseline projection when burn is implausible
 * for how much of the local day has actually elapsed.
 */
export function isStaleWhoopBurnForCalendarDay(input: {
  whoopSoFarKcal: number;
  logDateIso: string;
  now: Date;
  timezone: string;
}): boolean {
  const today = localDateInTimezone(input.now, input.timezone);
  if (input.logDateIso !== today) return false;

  const progress = actualDayProgressFraction(input.now, input.timezone);
  if (progress >= 0.15) return false;

  const hoursElapsed = Math.max(progress * 24, 0.25);
  const maxPassiveSoFar = MAX_PASSIVE_KCAL_PER_HOUR * hoursElapsed;
  return input.whoopSoFarKcal > maxPassiveSoFar + 180;
}

/** Extrapolate non-activity (baseline) burn to a full 24h day. Activity calories are excluded. */
export function projectBurnTo24h(input: {
  whoopSoFarKcal: number;
  activitiesTotalKcal: number;
  dayProgress: number;
}): BurnProjection | null {
  if (input.whoopSoFarKcal <= 0) return null;

  let baselineSoFar = input.whoopSoFarKcal - input.activitiesTotalKcal;
  if (baselineSoFar <= 0) return null;

  const lateDay = input.dayProgress >= MAX_DAY_PROGRESS;

  if (!lateDay) {
    const hoursElapsed = Math.max(input.dayProgress * 24, 0.25);
    const maxPassiveSoFar = Math.round(MAX_PASSIVE_KCAL_PER_HOUR * hoursElapsed);
    if (baselineSoFar > maxPassiveSoFar) {
      baselineSoFar = maxPassiveSoFar;
    }
  } else {
    baselineSoFar = Math.min(baselineSoFar, MAX_PASSIVE_KCAL_PER_DAY);
  }

  const extrapolationDivisor = Math.max(input.dayProgress, EXTRAPOLATION_MIN_PROGRESS);
  const baselineExtrapolated = lateDay
    ? baselineSoFar
    : Math.min(Math.round(baselineSoFar / extrapolationDivisor), MAX_PASSIVE_KCAL_PER_DAY);
  const baselineProjected = Math.round(baselineExtrapolated * NEAT_TEF_MULTIPLIER);

  return {
    dayProgress: input.dayProgress,
    baselineSoFarKcal: baselineSoFar,
    baselineExtrapolatedKcal: baselineExtrapolated,
    baselineProjectedKcal: baselineProjected,
    neatTefMultiplier: NEAT_TEF_MULTIPLIER,
    whoopSoFarKcal: input.whoopSoFarKcal,
    activitiesTotalKcal: input.activitiesTotalKcal,
  };
}

export function buildCalorieBurnSummary(input: {
  whoopTotalKcal: number | null;
  whoopConnected: boolean;
  activities: Array<{
    id: string;
    title: string;
    sources: string[];
    caloriesKcal: number | null;
    durationMin?: number | null;
    startTime?: string | null;
  }>;
  logDate?: string;
  now?: Date;
  timezone?: string;
}): CalorieBurnSummary {
  const withCalories = input.activities
    .filter((a): a is (typeof input.activities)[number] & { caloriesKcal: number } =>
      a.caloriesKcal != null && a.caloriesKcal > 0
    )
    .map((a) => ({
      id: a.id,
      title: a.title,
      caloriesKcal: Math.round(a.caloriesKcal),
      sources: a.sources,
      durationMin: a.durationMin ?? null,
      startTime: a.startTime ?? null,
    }));

  const activitiesTotalKcal = withCalories.reduce((sum, a) => sum + a.caloriesKcal, 0);
  const whoopTotalKcal =
    input.whoopTotalKcal != null && Number.isFinite(input.whoopTotalKcal)
      ? Math.max(0, Math.round(input.whoopTotalKcal))
      : null;

  const activitiesWithoutCalories = input.activities.filter(
    (a) => a.caloriesKcal == null || a.caloriesKcal <= 0
  ).length;

  const timezone = input.timezone ?? 'UTC';
  const now = input.now ?? new Date();
  const logDate = input.logDate ?? localDateInTimezone(now, timezone);

  let baselineKcal: number | null = null;
  let note: string | null = null;

  if (whoopTotalKcal != null) {
    if (activitiesTotalKcal > whoopTotalKcal) {
      baselineKcal = 0;
      note =
        'Summed activity calories exceed WHOOP daily total. Sessions may overlap or WHOOP is still updating.';
    } else {
      baselineKcal = whoopTotalKcal - activitiesTotalKcal;
    }
  } else if (input.whoopConnected) {
    note = 'WHOOP total burn will appear after your cycle syncs.';
  }

  let projection: BurnProjection | null = null;
  if (whoopTotalKcal != null && baselineKcal != null && baselineKcal > 0) {
    if (
      isStaleWhoopBurnForCalendarDay({
        whoopSoFarKcal: whoopTotalKcal,
        logDateIso: logDate,
        now,
        timezone,
      })
    ) {
      note =
        note ??
        'WHOOP burn still reflects your previous cycle. Baseline and NEAT+TEF projection resume after your next sync.';
    } else {
      const dayProgress = dayProgressForLogDate(logDate, now, timezone);
      projection = projectBurnTo24h({
        whoopSoFarKcal: whoopTotalKcal,
        activitiesTotalKcal,
        dayProgress,
      });
    }
  }

  return {
    whoopTotalKcal,
    whoopConnected: input.whoopConnected,
    activities: withCalories,
    activitiesTotalKcal,
    baselineKcal,
    projection,
    activitiesWithoutCalories,
    note,
  };
}
