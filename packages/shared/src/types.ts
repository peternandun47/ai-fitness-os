export type PhaseType = 'recomp' | 'cut' | 'lean_bulk' | 'maintain';
export type DayType = 'leg' | 'upper' | 'rest' | 'sport' | 'full';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type RecoveryBand = 'poor' | 'moderate' | 'good';
export type RuleAction = 'BLOCK' | 'CAP' | 'WARN' | 'SUGGEST' | 'ALLOW';
export type ActivityVerdict = 'allowed' | 'allowed_with_limits' | 'blocked' | 'rest_only';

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

export interface RuleResult {
  decision: ActivityVerdict;
  hardBlocks: string[];
  softCaps: string[];
  warnings: string[];
  suggestions: string[];
  rulesFired: string[];
}

export interface PlannedTargets {
  caloriesKcal: number;
  proteinG: number;
  dayType: DayType;
  calorieRangeMin?: number;
  calorieRangeMax?: number;
}

export interface ContextPacket {
  request: {
    type: string;
    activity?: string;
    userQuery: string;
  };
  user: {
    phase: PhaseType;
    goal: string;
    constraints: string[];
  };
  today: {
    calories: { eaten: number; target: number; remaining: number };
    protein: { eaten: number; target: number; remaining: number };
  };
  recovery: RecoveryState;
  soreness: SorenessMap;
  training: TrainingContext;
  injuries: Array<{ area: string; status: string; blocks: string[] }>;
  rulesResult: RuleResult;
  computedNumbers: Record<string, number | string | boolean | null>;
  confidence: { overall: number; foodToday: number; soreness: number };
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
  durationMin: number;
  distanceKm?: number | null;
  calories?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  elevationM?: number | null;
  relativeEffort?: number | null;
  avgWatts?: number | null;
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
}
