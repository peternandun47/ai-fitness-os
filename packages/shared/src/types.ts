export type PhaseType = 'recomp' | 'cut' | 'lean_bulk' | 'maintain';
export type DayType = 'leg' | 'upper' | 'rest' | 'sport' | 'full';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type RecoveryBand = 'poor' | 'moderate' | 'good';

export interface MacroRange {
  best: number;
  min: number;
  max: number;
}

export interface DailyNutritionStatus {
  caloriesEaten: number;
  caloriesTarget: number;
  caloriesRemaining: number;
  proteinEaten: number;
  proteinTarget: number;
  proteinRemaining: number;
  fatEaten: number;
  carbsEaten: number;
}

export interface SorenessMap {
  [muscleGroup: string]: number;
}

export interface InjuryConstraint {
  bodyArea: string;
  status: 'active' | 'healed' | 'monitor';
  restrictedMovements: string[];
  restrictedActivities: string[];
  painThresholdBlock: number;
}

export interface RecoveryState {
  sleepHours: number | null;
  hrvVsBaselinePct: number | null;
  manualEnergy: number | null;
  recoveryBand: RecoveryBand;
  restingHr: number | null;
  whoopRecoveryPct: number | null;
  whoopStrain: number | null;
  whoopStrain7dAvg: number | null;
  sleepScore: number | null;
  hrvMs: number | null;
  activeCalories: number | null;
}

export interface TrainingContext {
  yesterdayType: string | null;
  hoursSinceLegDay: number | null;
  legVolumePercentile: number | null;
  last48hHighImpact: boolean;
  weeklyHardSessions: number;
  weeklyCardioMinutes: number | null;
  lastCardioSummary: string | null;
  hoursSinceHardCardio: number | null;
}

export interface PlannedTargets {
  caloriesKcal: number;
  proteinG: number;
  dayType: DayType;
  calorieRangeMin?: number;
  calorieRangeMax?: number;
}

export interface FoodParseItem {
  name: string;
  quantity: number;
  unit: string;
  prepState?: 'raw' | 'cooked';
  cookingMethod?: string;
  oilMentioned?: boolean;
  confidence: number;
  assumptions: string[];
}

export interface FoodParseResult {
  items: FoodParseItem[];
  mealType?: MealType;
  needsClarification: string[];
}

export interface WorkoutParseSet {
  reps?: number;
  loadKg?: number;
  rpe?: number;
  isWarmup?: boolean;
  isFailure?: boolean;
  isDropSet?: boolean;
  side?: 'left' | 'right' | 'both';
}

export interface WorkoutParseExercise {
  name: string;
  canonicalId?: string;
  sets: WorkoutParseSet[];
  muscleGroups?: string[];
  notes?: string;
}

export interface WorkoutParseResult {
  exercises: WorkoutParseExercise[];
  workoutType?: 'lift' | 'cardio' | 'sport' | 'walk';
  tags?: string[];
  needsClarification: string[];
}

export interface CoachRecommendation {
  responseType: string;
  headline: string;
  /** Natural-language reply shown in chat — conversational, not templated. */
  coachMessage?: string;
  recommendation: Record<string, unknown>;
  rationaleBullets: string[];
  tradeoffs: string[];
  stopConditions: string[];
  nutritionNote?: string;
  followUpQuestions: string[];
  numbersCited: string[];
  confidence: number;
}

export interface WeeklyMetrics {
  weekStartDate: string;
  weightStart7dAvg: number | null;
  weightEnd7dAvg: number | null;
  weightDeltaKg: number | null;
  weeklyCalorieAvg: number | null;
  calorieTargetAvg: number | null;
  proteinHitDays: number;
  proteinHitRate: number;
  trainingVolumeByMuscle: Record<string, number>;
  sorenessTrend: Record<string, number>;
  strengthTrends: Record<string, { delta: number; direction: string }>;
  whoopRecoveryAvg: number | null;
  whoopStrainAvg: number | null;
  whoopSleepHoursAvg: number | null;
  whoopHardSessionDays: number;
}

export interface WearableDailyMetrics {
  metricDate: string;
  source: 'healthkit' | 'whoop' | 'garmin' | 'strava';
  steps?: number;
  restingHr?: number;
  hrvMs?: number;
  sleepMin?: number;
  sleepScore?: number;
  recoveryScore?: number;
  strainScore?: number;
  activeCalories?: number;
  hrvVsBaselinePct?: number;
  recoveryBand?: RecoveryBand;
}

/** Rich cardio session (primarily from Strava). */
export interface CardioSession {
  stravaId?: number;
  name?: string;
  sport: string;
  date: string;
  startTimeLocal?: string | null;
  durationMin: number;
  elapsedMin?: number | null;
  distanceKm?: number | null;
  calories?: number | null;
  kilojoules?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  hasHeartrate?: boolean | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  avgCadence?: number | null;
  elevationM?: number | null;
  elevHighM?: number | null;
  elevLowM?: number | null;
  relativeEffort?: number | null;
  avgWatts?: number | null;
  indoor?: boolean | null;
  commute?: boolean | null;
}

export interface CoachBrief {
  userQuestion: string;
  requestType: string;
  activity?: string;
  nutrition: string;
  whoop: string | null;
  strava: string | null;
  trainingLoad: string;
  soreness: string;
  injuries: string;
  signals: string;
  /** Flat key:value strings the model may cite exactly (e.g. "whoop_recovery_pct:74"). */
  citeableNumbers: Record<string, string | number | null>;
  memoryContext?: string;
  recentChat?: string;
}

export interface CoachMemoryUpdate {
  store:
    | 'rolling_summary'
    | 'goal_notes'
    | 'preference'
    | 'weekly_carry_forward'
    | 'open_loop'
    | 'daily_note'
    | 'illness_flag';
  action: 'set' | 'append' | 'resolve';
  key: string | null;
  value: string;
}

export interface TodayInsightSection {
  title: string;
  summary: string;
  bullets: string[];
}

/** Readable daily brief for Today dashboard (LLM or deterministic fallback). */
export interface TodayCoachBrief {
  headline: string;
  /** 2–3 sentence hero insight weaving nutrition, recovery, and training. */
  heroSummary: string;
  priorityAction: string;
  sections: TodayInsightSection[];
  source: 'llm' | 'fallback';
}

export interface HrZonesBucketSummary {
  zone1to3Min: number;
  zone4to5Min: number;
}

export interface HrZonesLoadSummary {
  today: HrZonesBucketSummary | null;
  week: HrZonesBucketSummary | null;
}

export interface CardioSnapshot {
  connected: boolean;
  lastSyncAt: string | null;
  todaySessions: CardioSession[];
  yesterdaySessions: CardioSession[];
  weekSessions: CardioSession[];
  weeklyMinutes: number;
  weeklyDistanceKm: { run: number; ride: number; swim: number };
  weeklyAvgHr: number | null;
  hardSessionDays7d: number;
  hoursSinceLastSession: number | null;
  hoursSinceLastHardCardio: number | null;
  lastSession: CardioSession | null;
  lastHardSession: CardioSession | null;
  /** Strava minutes already reflected in WHOOP strain/workouts (when both connected). */
  overlapMinutesWithWhoop?: number;
  /** Reported WHOOP HR zone time from workouts (Z1–3 and Z4–5). */
  hrZones?: HrZonesLoadSummary;
}
