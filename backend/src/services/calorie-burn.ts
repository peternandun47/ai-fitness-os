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
  /** Fraction of local calendar day elapsed (0.12–0.97). */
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

const MIN_DAY_PROGRESS = 0.12;
const MAX_DAY_PROGRESS = 0.97;

/** Resting extrapolation × this factor for non-exercise activity + thermic effect of food. */
export const NEAT_TEF_MULTIPLIER = 1.2;

function localDayProgress(now: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const elapsedMin = hour * 60 + minute;
  const raw = elapsedMin / (24 * 60);
  return Math.min(MAX_DAY_PROGRESS, Math.max(MIN_DAY_PROGRESS, raw));
}

/** Elapsed fraction of a log date in the athlete's timezone (for burn extrapolation). */
export function dayProgressForLogDate(
  logDateIso: string,
  now: Date = new Date(),
  timezone = 'UTC'
): number {
  const today = localDateInTimezone(now, timezone);
  if (logDateIso < today) return 1;
  if (logDateIso > today) return MIN_DAY_PROGRESS;
  return localDayProgress(now, timezone);
}

/** Extrapolate non-activity (baseline) burn to a full 24h day. Activity calories are excluded. */
export function projectBurnTo24h(input: {
  whoopSoFarKcal: number;
  activitiesTotalKcal: number;
  dayProgress: number;
}): BurnProjection | null {
  if (input.dayProgress >= MAX_DAY_PROGRESS || input.whoopSoFarKcal <= 0) return null;
  const baselineSoFar = input.whoopSoFarKcal - input.activitiesTotalKcal;
  if (baselineSoFar <= 0) return null;

  const baselineExtrapolated = Math.round(baselineSoFar / input.dayProgress);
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

  let baselineKcal: number | null = null;
  let note: string | null = null;

  if (whoopTotalKcal != null) {
    if (activitiesTotalKcal > whoopTotalKcal) {
      baselineKcal = 0;
      note =
        'Summed activity calories exceed WHOOP daily total — sessions may overlap or WHOOP is still updating.';
    } else {
      baselineKcal = whoopTotalKcal - activitiesTotalKcal;
    }
  } else if (input.whoopConnected) {
    note = 'WHOOP total burn will appear after your cycle syncs.';
  }

  let projection: BurnProjection | null = null;
  if (whoopTotalKcal != null && baselineKcal != null && baselineKcal > 0) {
    const dayProgress = dayProgressForLogDate(
      input.logDate ?? localDateInTimezone(input.now ?? new Date(), input.timezone ?? 'UTC'),
      input.now ?? new Date(),
      input.timezone ?? 'UTC'
    );
    projection = projectBurnTo24h({
      whoopSoFarKcal: whoopTotalKcal,
      activitiesTotalKcal,
      dayProgress,
    });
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
