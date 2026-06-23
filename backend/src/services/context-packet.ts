import type { ContextPacket, PhaseType } from '@ai-fitness-os/shared';
import { buildDailyRecommendation, type RecommendationInput } from './recommendation-engine';
import { computeRecoveryBand } from './calculations';
import { buildCoachBrief } from './llm-coach-context';

export interface ContextPacketInput {
  userQuery: string;
  requestType: string;
  activity?: string;
  userId: string;
  phase: PhaseType;
  goalNotes: string;
  constraintLabels: string[];
  recommendationInput: RecommendationInput;
  foodConfidenceToday: number;
  sorenessConfidence: number;
  memoryContext?: string;
  recentChat?: string;
}

export function buildContextPacket(input: ContextPacketInput): ContextPacket {
  const rec = buildDailyRecommendation(input.recommendationInput);
  const { nutrition, rules, targets } = rec;

  const overallConfidence = Math.min(
    input.foodConfidenceToday,
    input.sorenessConfidence,
    rules.decision === 'allowed' ? 0.9 : 0.85
  );

  const coachBrief = buildCoachBrief(
    {
      userQuery: input.userQuery,
      requestType: input.requestType,
      activity: input.activity,
      recommendationInput: input.recommendationInput,
      memoryContext: input.memoryContext,
      recentChat: input.recentChat,
    },
    {
      workoutRecommendation: rec.workoutRecommendation,
      cardioRecommendation: rec.cardioRecommendation,
      recoveryRecommendation: rec.recoveryRecommendation,
      nutrition: {
        caloriesEaten: nutrition.caloriesEaten,
        caloriesTarget: nutrition.caloriesTarget,
        caloriesRemaining: nutrition.caloriesRemaining,
        proteinEaten: nutrition.proteinEaten,
        proteinTarget: nutrition.proteinTarget,
        proteinRemaining: nutrition.proteinRemaining,
      },
      rules: {
        decision: rules.decision,
        hardBlocks: rules.hardBlocks,
        softCaps: rules.softCaps,
        warnings: rules.warnings,
      },
    }
  );

  return {
    request: {
      type: input.requestType,
      activity: input.activity,
      userQuery: input.userQuery,
    },
    user: {
      phase: input.phase,
      goal: input.goalNotes,
      constraints: input.constraintLabels,
    },
    today: {
      calories: {
        eaten: nutrition.caloriesEaten,
        target: nutrition.caloriesTarget,
        remaining: nutrition.caloriesRemaining,
      },
      protein: {
        eaten: nutrition.proteinEaten,
        target: nutrition.proteinTarget,
        remaining: nutrition.proteinRemaining,
      },
    },
    recovery: {
      sleepHours: input.recommendationInput.sleepHours,
      hrvVsBaselinePct: input.recommendationInput.hrvVsBaselinePct,
      manualEnergy: input.recommendationInput.manualEnergy,
      recoveryBand: input.recommendationInput.recoveryBand,
      restingHr: input.recommendationInput.restingHr ?? null,
      whoopRecoveryPct: input.recommendationInput.whoopRecoveryPct ?? null,
      whoopStrain: input.recommendationInput.whoopStrainToday ?? null,
      whoopStrain7dAvg: input.recommendationInput.whoopStrain7dAvg ?? null,
      sleepScore: input.recommendationInput.whoopSleepScore ?? null,
      hrvMs: input.recommendationInput.hrvMs ?? null,
      activeCalories: input.recommendationInput.whoopActiveCalories ?? null,
    },
    soreness: input.recommendationInput.soreness,
    training: {
      yesterdayType: input.recommendationInput.yesterdayWorkoutType,
      hoursSinceLegDay: null,
      legVolumePercentile: input.recommendationInput.weeklyLegVolumePercentile,
      last48hHighImpact: input.recommendationInput.legDomsHigh,
      weeklyHardSessions: input.recommendationInput.weeklyHardSessions,
      weeklyCardioMinutes: input.recommendationInput.cardio?.weeklyMinutes ?? null,
      lastCardioSummary: input.recommendationInput.cardio?.lastSession
        ? `${input.recommendationInput.cardio.lastSession.sport} ${input.recommendationInput.cardio.lastSession.distanceKm ?? ''}km`
        : null,
      hoursSinceHardCardio: input.recommendationInput.cardio?.hoursSinceLastHardCardio ?? null,
    },
    injuries: input.recommendationInput.injuries.map((i) => ({
      area: i.bodyArea,
      status: i.status,
      blocks: [...i.restrictedMovements, ...i.restrictedActivities],
    })),
    rulesResult: rules,
    computedNumbers: {
      ONLY_FROM_DB: true,
      calories_eaten: nutrition.caloriesEaten,
      calories_target: nutrition.caloriesTarget,
      calories_remaining: nutrition.caloriesRemaining,
      protein_eaten: nutrition.proteinEaten,
      protein_target: nutrition.proteinTarget,
      protein_remaining: nutrition.proteinRemaining,
      workout_recommendation: rec.workoutRecommendation,
      cardio_recommendation: rec.cardioRecommendation,
      recovery_recommendation: rec.recoveryRecommendation,
      day_type: targets.dayType,
      ...(input.recommendationInput.whoopRecoveryPct != null
        ? { whoop_recovery_pct: input.recommendationInput.whoopRecoveryPct }
        : {}),
      ...(input.recommendationInput.whoopStrainToday != null
        ? { whoop_strain: input.recommendationInput.whoopStrainToday }
        : {}),
      ...(input.recommendationInput.whoopStrain7dAvg != null
        ? { whoop_strain_7d_avg: input.recommendationInput.whoopStrain7dAvg }
        : {}),
      ...(input.recommendationInput.whoopSleepScore != null
        ? { whoop_sleep_score: input.recommendationInput.whoopSleepScore }
        : {}),
      ...(input.recommendationInput.restingHr != null ? { resting_hr: input.recommendationInput.restingHr } : {}),
      ...(input.recommendationInput.hrvMs != null ? { hrv_ms: input.recommendationInput.hrvMs } : {}),
      ...(input.recommendationInput.whoopActiveCalories != null
        ? { active_calories: input.recommendationInput.whoopActiveCalories }
        : {}),
      weekly_hard_sessions: input.recommendationInput.weeklyHardSessions,
      ...(input.recommendationInput.cardio?.connected
        ? {
            weekly_cardio_minutes: input.recommendationInput.cardio.weeklyMinutes,
            weekly_run_km: input.recommendationInput.cardio.weeklyDistanceKm.run,
            weekly_ride_km: input.recommendationInput.cardio.weeklyDistanceKm.ride,
            strava_hard_days_7d: input.recommendationInput.cardio.hardSessionDays7d,
          }
        : {}),
    },
    confidence: {
      overall: Math.round(overallConfidence * 100) / 100,
      foodToday: input.foodConfidenceToday,
      soreness: input.sorenessConfidence,
    },
    coachBrief,
  };
}

export function classifyIntent(query: string): { type: string; activity?: string } {
  const lower = query.toLowerCase();

  if (/calories?|protein.*left|how much.*left|remaining/i.test(lower)) {
    return { type: 'nutrition_status' };
  }

  if (/weekly|week review|progress this week/i.test(lower)) {
    return { type: 'weekly_review' };
  }

  if (/can i|should i|ok to|allowed to/i.test(lower)) {
    const activities = ['pickleball', 'run', 'running', 'squat', 'deadlift', 'walk', 'hike', 'swim', 'cycle'];
    for (const a of activities) {
      if (lower.includes(a)) return { type: 'activity_clearance', activity: a === 'running' ? 'running' : a };
    }
    return { type: 'activity_clearance', activity: 'general' };
  }

  if (looksLikeSorenessLog(lower)) {
    return { type: 'soreness_log' };
  }

  if (/leg day|workout|squat|bench|lift|trained|gym/i.test(lower)) {
    return { type: 'workout_log' };
  }

  if (/ate|breakfast|lunch|dinner|snack|food|roti|dal|rice|idli|sambar|curd|paneer|chicken/i.test(lower)) {
    return { type: 'food_log' };
  }

  if (/injury|wrist|shoulder|achilles|pain|surgery|constraint/i.test(lower)) {
    return { type: 'injury_update' };
  }

  if (/rescue|fix.*protein|low protein/i.test(lower)) {
    return { type: 'meal_rescue' };
  }

  return { type: 'daily_plan' };
}

function looksLikeSorenessLog(lower: string): boolean {
  if (/\b(log|update|record)\b.*\b(soreness|sore)\b/.test(lower)) return true;
  if (/\b(soreness|doms)\b/.test(lower)) return true;
  if (/\b\d+\s*(?:\/\s*10|out of 10)\b/.test(lower) && /\b(quad|hamstring|glute|calf|hip|adductor|achilles|shoulder|leg|bicep|tricep|chest|back|core|muscle)/.test(lower)) {
    return true;
  }
  if (/\b(quads|hamstrings|glutes|calves|adductors|achilles|shoulders|biceps|triceps)\b.*\b\d+\b/.test(lower)) {
    return true;
  }
  if (/\b(legs?|quads|hamstrings|glutes|calves|adductors|achilles)\b/.test(lower) && /\b(sore|tight|tender|wrecked|aching|painful|doms|stiff)\b/.test(lower)) {
    return true;
  }
  return false;
}

export function buildRecoveryFromWearable(wearable: {
  sleepMin?: number | null;
  hrvVsBaselinePct?: number | null;
  restingHr?: number | null;
  recoveryBand?: string | null;
} | null, manual: { sleepHours?: number | null; energy?: number | null; illnessFlag?: boolean }) {
  const sleepHours =
    manual.sleepHours ??
    (wearable?.sleepMin != null ? Math.round((wearable.sleepMin / 60) * 10) / 10 : null);

  return computeRecoveryBand({
    sleepHours,
    hrvVsBaselinePct: wearable?.hrvVsBaselinePct ?? null,
    manualEnergy: manual.energy ?? null,
    illnessFlag: manual.illnessFlag ?? false,
  });
}
