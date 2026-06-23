import type { ContextPacket, PhaseType } from '@ai-fitness-os/shared';
import { buildDailyRecommendation, type RecommendationInput } from './recommendation-engine';
import { computeRecoveryBand } from './calculations';
import { athleteContextToCoachBrief, type AthleteContext } from './athlete-context';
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

/** Build ContextPacket from a pre-computed unified AthleteContext (no duplicate recommendation pass). */
export function buildContextPacketFromAthlete(ctx: AthleteContext): ContextPacket {
  const rec = ctx.recommendation;
  const input = ctx.recommendationInput;
  const { nutrition, rules, targets } = rec;
  const f = ctx.facts;

  return {
    request: {
      type: ctx.overlays.requestType ?? 'daily_plan',
      activity: ctx.overlays.activity,
      userQuery: ctx.overlays.userQuery ?? '',
    },
    user: {
      phase: (ctx.profile.phase ?? 'recomp') as PhaseType,
      goal: ctx.profile.goalNotes ?? 'Body recomposition',
      constraints: ctx.profile.constraintLabels,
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
      sleepHours: input.sleepHours,
      hrvVsBaselinePct: input.hrvVsBaselinePct,
      manualEnergy: input.manualEnergy,
      recoveryBand: input.recoveryBand,
      restingHr: input.restingHr ?? null,
      whoopRecoveryPct: input.whoopRecoveryPct ?? null,
      whoopStrain: input.whoopStrainToday ?? null,
      whoopStrain7dAvg: input.whoopStrain7dAvg ?? null,
      sleepScore: input.whoopSleepScore ?? null,
      hrvMs: input.hrvMs ?? null,
      activeCalories: input.whoopActiveCalories ?? null,
    },
    soreness: input.soreness,
    training: {
      yesterdayType: input.yesterdayWorkoutType,
      hoursSinceLegDay: null,
      legVolumePercentile: input.weeklyLegVolumePercentile,
      last48hHighImpact: input.legDomsHigh,
      weeklyHardSessions: input.weeklyHardSessions,
      weeklyCardioMinutes: input.cardio?.weeklyMinutes ?? null,
      lastCardioSummary: input.cardio?.lastSession
        ? `${input.cardio.lastSession.sport} ${input.cardio.lastSession.distanceKm ?? ''}km`
        : null,
      hoursSinceHardCardio: input.cardio?.hoursSinceLastHardCardio ?? null,
    },
    injuries: input.injuries.map((i) => ({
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
      ...Object.fromEntries(
        Object.entries(ctx.citeableNumbers).filter(([k]) => k !== 'ONLY_FROM_DB')
      ),
    },
    confidence: f.confidence,
    coachBrief: athleteContextToCoachBrief(ctx),
  };
}

export function classifyIntent(query: string): { type: string; activity?: string } {
  const lower = query.toLowerCase();

  if (
    /\b(how many|how much|what'?s?|whats)\b.*\b(calories?|protein)\b.*\b(left|remaining)\b/i.test(lower) ||
    /\b(calories?|protein)\b.*\b(left|remaining)\b/i.test(lower) ||
    /\b(left|remaining)\b.*\b(calories?|protein)\b/i.test(lower)
  ) {
    return { type: 'nutrition_status' };
  }

  if (/approve.*(weekly|adjustment|calorie)|apply.*(adjustment|calorie)|yes.*apply/i.test(lower)) {
    return { type: 'weekly_review_approve' };
  }

  if (/weekly|week review|week summary|week recap|progress this week|how did my week|this week go/i.test(lower)) {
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

  if (looksLikeWorkoutLog(lower)) {
    return { type: 'workout_log' };
  }

  if (looksLikeFoodLog(lower)) {
    return { type: 'food_log' };
  }

  if (looksLikeInjuryUpdate(lower)) {
    return { type: 'injury_update' };
  }

  if (/rescue|fix.*protein|low protein/i.test(lower)) {
    return { type: 'meal_rescue' };
  }

  if (looksLikeOpenChat(query)) {
    return { type: 'open_chat' };
  }

  return { type: 'daily_plan' };
}

/** Life, mental health, entertainment, sport theory — not operational fitness logging. */
export function looksLikeOpenChat(query: string): boolean {
  const lower = query.toLowerCase();

  if (/\b(suicid|kill myself|self.?harm|want to die|end my life)\b/.test(lower)) return true;
  if (/\b(mental health|therapy|therapist|panic attack|feeling down|burnt out|burnout)\b/.test(lower)) {
    return !/\b(workout|train|gym session|leg day|calories left)\b/.test(lower);
  }
  if (/\b(anxious|anxiety|depressed|depression)\b/.test(lower)) {
    return !/\b(workout|train|gym|calories|protein)\b/.test(lower);
  }
  if (/\b(movie|film|netflix|series|tv show|bollywood|hollywood|cinematography|what should i watch)\b/.test(lower)) {
    return !/\b(calories|protein|workout|train today)\b/.test(lower);
  }
  if (/\b(what did you think|have you seen|did you watch|thoughts on|opinion on)\b/.test(lower)) {
    return !/\b(workout|train|calories|protein|leg day)\b/.test(lower);
  }
  if (/\b(cricket|ipl|test match|fast bowling|bowling action|batting technique|biomechanics)\b/.test(lower)) {
    if (/\b(my form|can i bowl|should i play|today|training load)\b/.test(lower)) return false;
    return true;
  }
  if (/\b(recommend|favourite|favorite)\b/.test(lower) && /\b(book|podcast|album|song)\b/.test(lower)) {
    return true;
  }
  return false;
}

function looksLikeFoodLog(lower: string): boolean {
  if (/^(breakfast|lunch|dinner|snack)\s*:/i.test(lower)) return true;
  if (/\b(just ate|had for|log(ged)? my|ate my)\b/.test(lower)) return true;
  if (/\bi (had|ate|just ate|just had)\b/.test(lower)) return true;
  if (/\b(my |for )(breakfast|lunch|dinner|snack)\b/.test(lower) && /\b(was|had|ate|included)\b/.test(lower)) {
    return true;
  }
  if (
    /\b(breakfast|lunch|dinner|snack)\b/.test(lower) &&
    /\b(roti|dal|rice|idli|dosa|chicken|paneer|curd|sambar|\d+\s*kcal)\b/.test(lower)
  ) {
    return true;
  }
  if (/\d+\s*(kcal|calories?)\b/.test(lower) && /\b(ate|had|lunch|dinner|breakfast|meal)\b/.test(lower)) {
    return true;
  }
  if (/\b(roti|dal|idli|sambar|dosa|rajma|paneer)\b/.test(lower) && /\b(\d+|two|three|four|had|ate|with|and)\b/.test(lower)) {
    return true;
  }
  return false;
}

function looksLikeWorkoutLog(lower: string): boolean {
  if (/\d+\s*x\s*\d+/.test(lower)) return true;
  if (
    /\b(squat|deadlift|bench|ohp|leg press|hip thrust|curls|pull.?up)\b/.test(lower) &&
    /\b(\d+\s*kg|sets?|reps?|@\s*\d+)\b/.test(lower)
  ) {
    return true;
  }
  if (/\b(leg day|workout log|logged (my )?workout|trained (legs|chest|back|upper|lower))\b/.test(lower)) {
    return true;
  }
  if (/\b(gym|leg day)\b/.test(lower) && /\b(today|this morning|just|finished|done)\b/.test(lower)) {
    return true;
  }
  return false;
}

function looksLikeInjuryUpdate(lower: string): boolean {
  if (/\b(injury|injured|surgery|torn|strained|sprained|fracture)\b/.test(lower)) return true;
  if (
    /\b(achilles|shoulder|wrist|knee|adductor|groin|elbow|hip)\b/.test(lower) &&
    /\b(pain|hurt|injury|flare|resolved|healed|better|worse|acting up)\b/.test(lower)
  ) {
    return true;
  }
  if (/\b(resolved|healed|cleared|no more pain)\b/.test(lower) && /\b(shoulder|wrist|achilles|injury|knee)\b/.test(lower)) {
    return true;
  }
  return false;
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
