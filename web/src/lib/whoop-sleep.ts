export type SleepStages = {
  remMin: number | null;
  deepMin: number | null;
  lightMin: number | null;
  awakeMin: number | null;
  inBedMin: number | null;
};

export type WhoopTrendDay = {
  date: string;
  recovery: number | null;
  strain: number | null;
  sleepStages?: SleepStages | null;
  workouts?: Array<{
    type: string;
    durationMin: number;
    strain: number | null;
    avgHr: number | null;
    maxHr: number | null;
    calories: number | null;
    startTimeLocal: string | null;
  }>;
};

export function hasUsableSleepStages(stages: SleepStages | null | undefined): stages is SleepStages {
  if (!stages) return false;
  return [stages.remMin, stages.deepMin, stages.lightMin, stages.awakeMin, stages.inBedMin].some(
    (m) => m != null && m > 0
  );
}

export function asleepMinutesFromStages(stages: SleepStages): number {
  const asleep = [stages.deepMin, stages.remMin, stages.lightMin]
    .filter((m): m is number => m != null && m > 0)
    .reduce((sum, m) => sum + m, 0);
  if (asleep > 0) return asleep;
  if (stages.inBedMin != null && stages.inBedMin > 0) {
    const awake = stages.awakeMin ?? 0;
    return Math.max(0, stages.inBedMin - awake);
  }
  return 0;
}

export function asleepHoursFromStages(stages: SleepStages): number | null {
  const min = asleepMinutesFromStages(stages);
  if (min <= 0) return null;
  return Math.round((min / 60) * 10) / 10;
}

export function resolveWhoopDayView(input: {
  todayDate: string;
  trend: WhoopTrendDay[] | undefined;
  selectedDate: string | null;
  todaySleepStages: SleepStages | null | undefined;
  todayWorkouts: WhoopTrendDay['workouts'];
}): {
  activeDate: string;
  sleepStages: SleepStages | null;
  workouts: NonNullable<WhoopTrendDay['workouts']>;
  showSleepEmpty: boolean;
  footerSleepHours: number | null;
} {
  const trend = input.trend ?? [];
  const activeDate =
    input.selectedDate && trend.some((t) => t.date === input.selectedDate)
      ? input.selectedDate
      : input.todayDate;
  const trendDay = trend.find((t) => t.date === activeDate);
  const trendSleep = trendDay?.sleepStages;
  const todaySleep = hasUsableSleepStages(input.todaySleepStages) ? input.todaySleepStages : null;

  const sleepStages =
    hasUsableSleepStages(trendSleep) ? trendSleep : activeDate === input.todayDate ? todaySleep : null;

  const trendWorkouts = trendDay?.workouts ?? [];
  const workouts =
    activeDate === input.todayDate
      ? trendWorkouts.length > 0
        ? trendWorkouts
        : input.todayWorkouts ?? []
      : trendWorkouts;

  const footerSleepHours =
    sleepStages != null
      ? asleepHoursFromStages(sleepStages)
      : activeDate === input.todayDate
        ? null
        : null;

  const showSleepEmpty =
    trend.length > 1 &&
    input.selectedDate != null &&
    input.selectedDate === activeDate &&
    sleepStages == null;

  return {
    activeDate,
    sleepStages,
    workouts,
    showSleepEmpty,
    footerSleepHours,
  };
}
