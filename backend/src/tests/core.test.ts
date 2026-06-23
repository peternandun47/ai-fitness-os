import { describe, it, expect } from 'vitest';
import {
  mifflinStJeorTdee,
  proteinTarget,
  sevenDayAverage,
  computeMacrosForQuantity,
  computeRecoveryBand,
  recompPhaseSignal,
} from '../services/calculations';
import { evaluateRules } from '../services/rules-engine';
import { buildDailyRecommendation } from '../services/recommendation-engine';
import { classifyIntent, looksLikeOpenChat } from '../services/context-packet';
import { resolveChatIntent } from '../services/intent-router';
import { parseSorenessText } from '../services/soreness-parser';
import { enrichWorkoutSession } from '../services/workout-parser';
import { formatCoachResponse } from '../services/coach';
import { buildRulesNarrative } from '../services/coaching-stack';
import { validateCoachOutput } from '../validators/coach-output';
import { isHardCardioSession, formatCardioSummary, formatCardioSessionForLlm } from '../services/cardio-context';
import { buildCoachLlmUserMessage } from '../services/llm-coach-context';
import {
  countDedupedHardDays,
  dedupeCardioWithWhoop,
  sessionOverlapsWhoopWorkout,
} from '../services/wearable-dedup';
import { buildTodayActivities } from '../services/today-activities';
import { resolveHistoryRange } from '../services/training-dashboard';
import {
  athleteContextToCoachBrief,
  formatAthleteContextForChat,
  formatAthleteContextForToday,
  formatAthleteContextForWeekly,
  type AthleteContext,
} from '../services/athlete-context';
import { buildTodayBriefFingerprint } from '../services/today-brief-cache';
import { formatRecentDecisionsForLlm } from '../services/coach-decision-history';
import { parseInjuryUpdate, injuryClarificationMessage } from '../services/injury-update';
import { compareProgression, formatProgressionNote, compareExerciseProgression, formatExerciseProgressionNotes } from '../services/workout-parser';
import { formatWeeklyReviewChatResponse, weeklyReviewChatActions } from '../services/weekly-review-chat';
import { pickDisplayMemoryLine } from '../services/coach-memory';
import { computeEnergyBalance } from '../services/energy-balance';
import { computeGoalEnergyPlan } from '../services/goal-energy-plan';
import type { ContextPacket, CardioSession, CardioSnapshot } from '@ai-fitness-os/shared';

describe('calculations', () => {
  it('computes TDEE', () => {
    const tdee = mifflinStJeorTdee('male', 80, 175, 30);
    expect(tdee).toBeGreaterThan(2000);
  });

  it('computes protein target', () => {
    expect(proteinTarget(80, 'recomp')).toBeGreaterThanOrEqual(128);
  });

  it('computes 7-day average', () => {
    expect(sevenDayAverage([78, 78.2, 78.1, 77.9, 78, 78.1, 78])).toBeCloseTo(78.04, 0);
  });

  it('computes macros for quantity', () => {
    const macros = computeMacrosForQuantity({ calories: 297, protein: 9.4, fat: 2.5, carbs: 58 }, 80);
    expect(macros.best).toBeGreaterThan(200);
    expect(macros.protein).toBeGreaterThan(7);
  });

  it('classifies recovery band', () => {
    expect(computeRecoveryBand({ sleepHours: 5, hrvVsBaselinePct: -20, manualEnergy: 4 })).toBe('poor');
    expect(computeRecoveryBand({ sleepHours: 8, hrvVsBaselinePct: 0, manualEnergy: 8 })).toBe('good');
  });
});

describe('rules engine', () => {
  it('blocks running on high leg DOMS', () => {
    const result = evaluateRules({
      activity: 'running',
      soreness: { quads: 7, hip_flexors: 6, adductors: 4, achilles: 2 },
      injuries: [],
      recoveryBand: 'good',
      sleepHours: 7,
      hrvVsBaselinePct: 0,
      proteinRemaining: 67,
      proteinEaten: 98,
      proteinTarget: 165,
      fatEaten: 40,
      fatTarget: 70,
      caloriesRemaining: 910,
      weeklyCalorieAvg: 2100,
      calorieTarget: 2150,
      weightTrendKgPerWeek: 0,
      legDomsHigh: true,
      weeklyLegVolumePercentile: 88,
      weeklyHardSessions: 2,
      illnessFlag: false,
      hourOfDay: 10,
      achillesPain: 2,
    });

    expect(result.decision).toBe('blocked');
    expect(result.rulesFired).toContain('M001');
    expect(result.hardBlocks).toContain('running');
  });

  it('blocks running on Achilles pain', () => {
    const result = evaluateRules({
      activity: 'running',
      soreness: { achilles: 5 },
      injuries: [],
      recoveryBand: 'moderate',
      sleepHours: 7,
      hrvVsBaselinePct: null,
      proteinRemaining: 50,
      proteinEaten: 115,
      proteinTarget: 165,
      fatEaten: 50,
      fatTarget: 70,
      caloriesRemaining: 800,
      weeklyCalorieAvg: null,
      calorieTarget: 2150,
      weightTrendKgPerWeek: null,
      legDomsHigh: false,
      weeklyLegVolumePercentile: null,
      weeklyHardSessions: 0,
      illnessFlag: false,
      hourOfDay: 8,
      achillesPain: 5,
    });

    expect(result.hardBlocks).toContain('running');
  });
});

describe('recommendation engine', () => {
  it('adds leg day calorie bump', () => {
    const rec = buildDailyRecommendation({
      userId: 'test',
      date: new Date(),
      dayType: 'leg',
      baseCalories: 2150,
      baseProtein: 165,
      legDayBump: 200,
      meals: [],
      soreness: {},
      injuries: [],
      recoveryBand: 'good',
      sleepHours: 7,
      hrvVsBaselinePct: null,
      manualEnergy: 7,
      illnessFlag: false,
      weightHistory: [],
      weeklyCalorieAvgs: [],
      calorieTargetBase: 2150,
      weeklyLegVolumePercentile: null,
      weeklyHardSessions: 0,
      legDomsHigh: false,
      yesterdayWorkoutType: null,
    });

    expect(rec.targets.caloriesKcal).toBe(2350);
    expect(rec.targets.proteinG).toBe(175);
  });

  it('rest day with green WHOOP does not suggest moderate run', () => {
    const rec = buildDailyRecommendation({
      userId: 'test',
      date: new Date(),
      dayType: 'rest',
      baseCalories: 2150,
      baseProtein: 165,
      legDayBump: 200,
      meals: [],
      soreness: {},
      injuries: [],
      recoveryBand: 'good',
      sleepHours: 8,
      hrvVsBaselinePct: 0,
      manualEnergy: 7,
      illnessFlag: false,
      weightHistory: [],
      weeklyCalorieAvgs: [],
      calorieTargetBase: 2150,
      weeklyLegVolumePercentile: null,
      weeklyHardSessions: 1,
      legDomsHigh: false,
      yesterdayWorkoutType: null,
      whoopRecoveryPct: 76,
      cardio: {
        connected: true,
        lastSyncAt: null,
        todaySessions: [],
        yesterdaySessions: [],
        weekSessions: [],
        weeklyMinutes: 60,
        weeklyDistanceKm: { run: 10, ride: 0, swim: 0 },
        weeklyAvgHr: 140,
        hardSessionDays7d: 1,
        hoursSinceLastSession: 30,
        hoursSinceLastHardCardio: 30,
        lastSession: null,
        lastHardSession: null,
      },
    });

    expect(rec.trainingPosture).toBe('cap');
    expect(rec.todayCoaching).toMatch(/active recovery/i);
    expect(rec.todayCoaching).not.toMatch(/45–60|moderate run/i);
  });

  it('training day with green WHOOP gets push coaching', () => {
    const rec = buildDailyRecommendation({
      userId: 'test',
      date: new Date(),
      dayType: 'upper',
      baseCalories: 2150,
      baseProtein: 165,
      legDayBump: 200,
      meals: [],
      soreness: {},
      injuries: [],
      recoveryBand: 'good',
      sleepHours: 8,
      hrvVsBaselinePct: 0,
      manualEnergy: 7,
      illnessFlag: false,
      weightHistory: [],
      weeklyCalorieAvgs: [],
      calorieTargetBase: 2150,
      weeklyLegVolumePercentile: null,
      weeklyHardSessions: 1,
      legDomsHigh: false,
      yesterdayWorkoutType: null,
      whoopRecoveryPct: 76,
      whoopConnected: true,
      stravaConnected: true,
      cardio: {
        connected: true,
        lastSyncAt: null,
        todaySessions: [],
        yesterdaySessions: [],
        weekSessions: [],
        weeklyMinutes: 60,
        weeklyDistanceKm: { run: 10, ride: 0, swim: 0 },
        weeklyAvgHr: 140,
        hardSessionDays7d: 1,
        hoursSinceLastSession: 30,
        hoursSinceLastHardCardio: 30,
        lastSession: null,
        lastHardSession: null,
      },
      whoopWeek: [],
    });

    expect(rec.trainingPosture).toBe('push');
    expect(rec.todayCoaching).toMatch(/green light/i);
    expect(rec.todayCoaching).not.toMatch(/moderate run/i);
  });
});

describe('intent classification', () => {
  it('detects pickleball clearance', () => {
    expect(classifyIntent('Can I play pickleball today?').type).toBe('activity_clearance');
    expect(classifyIntent('Can I play pickleball today?').activity).toBe('pickleball');
  });

  it('detects nutrition status', () => {
    expect(classifyIntent('How many calories left today?').type).toBe('nutrition_status');
    expect(classifyIntent('protein remaining?').type).toBe('nutrition_status');
    expect(classifyIntent('lunch: 2 roti, dal, chicken ~1500 calories').type).toBe('food_log');
  });

  it('detects soreness logging before workout logging', () => {
    expect(classifyIntent('Quads are pretty sore today, about 6/10').type).toBe('soreness_log');
    expect(classifyIntent('Leg day squats 4x8 at 100kg').type).toBe('workout_log');
    expect(classifyIntent('How did my week go?').type).toBe('weekly_review');
    expect(classifyIntent('approve adjustment').type).toBe('weekly_review_approve');
    expect(classifyIntent('My shoulder pain is resolved now').type).toBe('injury_update');
  });

  it('resolveChatIntent falls back to rules without API key', async () => {
    const prev = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const intent = await resolveChatIntent('How many calories left today?');
    expect(intent.type).toBe('nutrition_status');
    expect(intent.source).toBe('rules');
    if (prev) process.env.OPENAI_API_KEY = prev;
  });

  it('resolveChatIntent uses rules fast-path for food_log (no LLM router)', async () => {
    const prev = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-test-should-not-be-called';
    const intent = await resolveChatIntent('lunch: 2 roti, dal, chicken');
    expect(intent.type).toBe('food_log');
    expect(intent.source).toBe('rules');
    if (prev) process.env.OPENAI_API_KEY = prev;
    else delete process.env.OPENAI_API_KEY;
  });

  it('does not mis-route films or casual food mentions as food_log', () => {
    expect(classifyIntent('The chicken scene in that film was wild').type).toBe('open_chat');
    expect(classifyIntent('What did you think of Dune 2?').type).toBe('open_chat');
    expect(classifyIntent('lunch: 2 roti, dal, chicken').type).toBe('food_log');
  });

  it('routes mental health and cricket theory to open_chat', () => {
    expect(classifyIntent("I've been feeling really anxious lately").type).toBe('open_chat');
    expect(classifyIntent('Explain fast bowling biomechanics in cricket').type).toBe('open_chat');
    expect(looksLikeOpenChat('Recommend a good Netflix series')).toBe(true);
  });

  it('resolveChatIntent fast-paths open_chat without LLM router', async () => {
    const prev = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-test-should-not-be-called';
    const intent = await resolveChatIntent('What did you think of Dune 2?');
    expect(intent.type).toBe('open_chat');
    expect(intent.source).toBe('rules');
    if (prev) process.env.OPENAI_API_KEY = prev;
    else delete process.env.OPENAI_API_KEY;
  });
});

describe('soreness parser', () => {
  it('parses explicit muscle scores', () => {
    const result = parseSorenessText('Quads 7, adductors 5/10');
    expect(result.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ muscleGroup: 'quads', score: 7 }),
        expect.objectContaining({ muscleGroup: 'adductors', score: 5 }),
      ])
    );
  });

  it('parses qualitative leg soreness', () => {
    const result = parseSorenessText('Legs are wrecked from yesterday');
    expect(result.entries.length).toBeGreaterThanOrEqual(3);
    expect(result.entries.some((e) => e.muscleGroup === 'quads' && e.score >= 7)).toBe(true);
  });

  it('flags pain vs soreness', () => {
    const result = parseSorenessText('Achilles pain 5/10');
    expect(result.entries).toEqual(
      expect.arrayContaining([expect.objectContaining({ muscleGroup: 'achilles', score: 5, painVsSoreness: 'pain' })])
    );
  });
});

describe('workout parser enrichment', () => {
  it('tags high leg volume', () => {
    const session = enrichWorkoutSession({
      exercises: [{
        name: 'squat',
        muscleGroups: ['quads', 'glutes'],
        sets: Array.from({ length: 4 }, () => ({ reps: 8, loadKg: 100, rpe: 8 })),
      }, {
        name: 'leg press',
        muscleGroups: ['quads'],
        sets: Array.from({ length: 3 }, () => ({ reps: 12, loadKg: 200 })),
      }],
      needsClarification: [],
    });
    expect(session.fatigueScore).toBeGreaterThan(3);
    expect(session.totalVolumeKg).toBeGreaterThan(0);
  });
});

describe('coach output validator', () => {
  it('uses coach_message for chat display', () => {
    const formatted = formatCoachResponse({
      responseType: 'test',
      headline: 'Ignored headline',
      coachMessage: "You're in a good spot today. Keep protein high tonight.",
      recommendation: {},
      rationaleBullets: ['bullet'],
      tradeoffs: [],
      stopConditions: [],
      followUpQuestions: [],
      numbersCited: [],
      confidence: 0.9,
    });
    expect(formatted).toBe("You're in a good spot today. Keep protein high tonight.");
    expect(formatted).not.toContain('**Why**');
  });

  it('strips invalid number citations', () => {
    const context: ContextPacket = {
      request: { type: 'nutrition_status', userQuery: 'test' },
      user: { phase: 'recomp', goal: 'test', constraints: [] },
      today: {
        calories: { eaten: 1240, target: 2150, remaining: 910 },
        protein: { eaten: 98, target: 165, remaining: 67 },
      },
      recovery: { sleepHours: 7, hrvVsBaselinePct: null, manualEnergy: 6, recoveryBand: 'moderate', restingHr: null },
      soreness: {},
      training: { yesterdayType: null, hoursSinceLegDay: null, legVolumePercentile: null, last48hHighImpact: false, weeklyHardSessions: 0, weeklyCardioMinutes: null, lastCardioSummary: null, hoursSinceHardCardio: null },
      injuries: [],
      rulesResult: { decision: 'allowed', hardBlocks: [], softCaps: [], warnings: [], suggestions: [], rulesFired: [] },
      computedNumbers: { ONLY_FROM_DB: true },
      confidence: { overall: 0.9, foodToday: 0.8, soreness: 0.9 },
      coachBrief: {
        userQuestion: 'test',
        requestType: 'nutrition_status',
        nutrition: 'test',
        whoop: null,
        strava: null,
        trainingLoad: 'test',
        soreness: 'none',
        injuries: 'none',
        rulesVerdict: 'allowed',
        precomputedAdvice: { workout: 'ok', cardio: 'ok', recovery: 'ok' },
        citeableNumbers: {
          calories_remaining: 910,
          calories_eaten: 1240,
          calories_target: 2150,
          protein_remaining: 67,
        },
      },
    };

    const validated = validateCoachOutput({
      responseType: 'test',
      headline: 'Test',
      recommendation: {},
      rationaleBullets: ['910 kcal left'],
      tradeoffs: [],
      stopConditions: [],
      followUpQuestions: [],
      numbersCited: ['calories_remaining:910', 'fake_number:9999'],
      confidence: 0.9,
    }, context);

    expect(validated.numbersCited.some((n) => n.includes('9999'))).toBe(false);
    expect(validated.numbersCited.some((n) => n.includes('910'))).toBe(true);
  });
});

describe('rules narrator (coaching stack)', () => {
  const baseContext: ContextPacket = {
    request: { type: 'daily_plan', userQuery: 'Should I train legs today?' },
    user: { phase: 'recomp', goal: 'fat loss', constraints: [] },
    today: {
      calories: { eaten: 800, target: 2100, remaining: 1300 },
      protein: { eaten: 60, target: 150, remaining: 90 },
    },
    recovery: { sleepHours: 7, hrvVsBaselinePct: -5, manualEnergy: 6, recoveryBand: 'moderate', restingHr: 58 },
    soreness: { quads: 6 },
    training: { yesterdayType: 'legs', hoursSinceLegDay: 20, legVolumePercentile: 80, last48hHighImpact: true, weeklyHardSessions: 3, weeklyCardioMinutes: 90, lastCardioSummary: null, hoursSinceHardCardio: 30 },
    injuries: [],
    rulesResult: { decision: 'allowed_with_limits', hardBlocks: [], softCaps: ['cardio_intensity'], warnings: ['Leg soreness elevated'], suggestions: [], rulesFired: ['M001'] },
    computedNumbers: {
      workout_recommendation: 'Upper body or light technique work.',
      cardio_recommendation: 'Easy 30 min spin if you add cardio.',
      recovery_recommendation: 'Mobility and sleep priority tonight.',
    },
    confidence: { overall: 0.85, foodToday: 0.8, soreness: 0.9 },
    coachBrief: {
      userQuestion: 'Should I train legs today?',
      requestType: 'daily_plan',
      nutrition: 'test',
      whoop: null,
      strava: null,
      trainingLoad: 'test',
      soreness: 'quads 6',
      injuries: 'none',
      rulesVerdict: 'allowed_with_limits',
      precomputedAdvice: { workout: 'Upper body', cardio: 'Easy spin', recovery: 'Mobility' },
      citeableNumbers: { calories_remaining: 1300, protein_remaining: 90 },
    },
  };

  it('weaves pre-computed recommendations into prose', () => {
    const out = buildRulesNarrative(baseContext);
    expect(out.coachMessage).toContain('Upper body or light technique work');
    expect(out.coachMessage).toContain('1300');
    expect(out.coachMessage).not.toContain('**Why**');
  });

  it('nutrition_status explains empty ledger vs estimates', () => {
    const empty = buildRulesNarrative({
      ...baseContext,
      request: { type: 'nutrition_status', userQuery: 'calories left?' },
      today: {
        calories: { eaten: 0, target: 2100, remaining: 2100 },
        protein: { eaten: 0, target: 150, remaining: 150 },
      },
    });
    expect(empty.coachMessage).toMatch(/don't see anything logged/i);
    expect(empty.coachMessage).toMatch(/plain language/i);
  });
});

describe('cardio context', () => {
  it('flags hard run from relative effort and formats summary', () => {
    const session: CardioSession = {
      sport: 'run',
      date: '2026-06-22',
      durationMin: 50,
      distanceKm: 10,
      avgHr: 162,
      avgPaceMinPerKm: 5.0,
      relativeEffort: 72,
    };
    expect(isHardCardioSession(session)).toBe(true);
    expect(formatCardioSummary(session)).toContain('10 km');
    expect(formatCardioSummary(session)).toContain('162 bpm');
  });

  it('formats rich session line for LLM context', () => {
    const session: CardioSession = {
      sport: 'run',
      date: '2026-06-22',
      startTimeLocal: '06:30',
      durationMin: 50,
      distanceKm: 10,
      avgHr: 162,
      maxHr: 178,
      avgPaceMinPerKm: 5.0,
      elevationM: 120,
      relativeEffort: 72,
      indoor: false,
    };
    const line = formatCardioSessionForLlm(session);
    expect(line).toContain('06:30');
    expect(line).toContain('10 km');
    expect(line).toContain('HR 162 avg');
    expect(line).toContain('relative effort 72');
  });
});

describe('llm coach context', () => {
  it('builds readable sections for the coach model', () => {
    const msg = buildCoachLlmUserMessage({
      request: { type: 'daily_plan', userQuery: 'Can I run today?' },
      user: { phase: 'recomp', goal: 'cut', constraints: [] },
      today: {
        calories: { eaten: 1000, target: 2000, remaining: 1000 },
        protein: { eaten: 80, target: 160, remaining: 80 },
      },
      recovery: {
        sleepHours: 7,
        hrvVsBaselinePct: null,
        manualEnergy: null,
        recoveryBand: 'good',
        restingHr: 52,
        whoopRecoveryPct: 80,
        whoopStrain: 8,
        whoopStrain7dAvg: 10,
        sleepScore: 85,
        hrvMs: 65,
        activeCalories: null,
      },
      soreness: {},
      training: {
        yesterdayType: null,
        hoursSinceLegDay: null,
        legVolumePercentile: null,
        last48hHighImpact: false,
        weeklyHardSessions: 2,
        weeklyCardioMinutes: 90,
        lastCardioSummary: 'run 8km',
        hoursSinceHardCardio: 30,
      },
      injuries: [],
      rulesResult: { decision: 'allowed', hardBlocks: [], softCaps: [], warnings: [], suggestions: [], rulesFired: [] },
      computedNumbers: {},
      confidence: { overall: 0.9, foodToday: 0.9, soreness: 0.9 },
      coachBrief: {
        userQuestion: 'Can I run today?',
        requestType: 'activity_clearance',
        activity: 'running',
        nutrition: '1000 kcal left',
        whoop: 'Recovery: 80%',
        strava: '7-day unique cardio: 90 min',
        trainingLoad: 'Recovery band: good',
        soreness: 'No soreness',
        injuries: 'None',
        rulesVerdict: 'Decision: allowed',
        precomputedAdvice: { workout: 'Go', cardio: 'Easy run OK', recovery: 'Good' },
        citeableNumbers: { calories_remaining: 1000, whoop_recovery_pct: 80 },
      },
    });

    expect(msg).toContain('## User question');
    expect(msg).toContain('Can I run today?');
    expect(msg).toContain('## Strava cardio');
    expect(msg).toContain('whoop_recovery_pct: 80');
  });
});

describe('wearable dedup', () => {
  it('matches overlapping whoop and strava sessions', () => {
    const strava: CardioSession = {
      sport: 'run',
      date: '2026-06-22',
      durationMin: 42,
      distanceKm: 8,
      avgHr: 158,
    };
    expect(
      sessionOverlapsWhoopWorkout(strava, { type: 'running', durationMin: 40, calories: 400 })
    ).toBe(true);
    expect(
      sessionOverlapsWhoopWorkout(strava, { type: 'cycling', durationMin: 40 })
    ).toBe(false);
  });

  it('dedupes strava load when whoop already logged the same effort', () => {
    const cardio: CardioSnapshot = {
      connected: true,
      lastSyncAt: null,
      todaySessions: [],
      yesterdaySessions: [],
      weekSessions: [
        {
          sport: 'run',
          date: '2026-06-22',
          durationMin: 42,
          distanceKm: 8,
          relativeEffort: 70,
        },
        {
          sport: 'ride',
          date: '2026-06-21',
          durationMin: 60,
          distanceKm: 25,
        },
      ],
      weeklyMinutes: 102,
      weeklyDistanceKm: { run: 8, ride: 25, swim: 0 },
      weeklyAvgHr: null,
      hardSessionDays7d: 1,
      hoursSinceLastSession: 2,
      hoursSinceLastHardCardio: 2,
      lastSession: null,
      lastHardSession: null,
    };

    const deduped = dedupeCardioWithWhoop(
      cardio,
      [{ metricDate: '2026-06-22', source: 'whoop', strainScore: 15 }],
      { '2026-06-22': [{ type: 'running', durationMin: 41 }] },
      '2026-06-22'
    );

    expect(deduped.weekSessions).toHaveLength(1);
    expect(deduped.weekSessions[0].sport).toBe('ride');
    expect(deduped.overlapMinutesWithWhoop).toBe(42);
    expect(deduped.weeklyMinutes).toBe(102);
    expect(countDedupedHardDays([{ metricDate: '2026-06-22', source: 'whoop', strainScore: 15 }], deduped)).toBe(1);
  });
});

describe('today activities', () => {
  it('merges overlapping whoop and strava into one row', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [],
      whoopWorkouts: [
        { type: 'running', durationMin: 42, strain: 12.4, avgHr: 158, maxHr: 172, calories: 480, startTimeLocal: '07:15' },
      ],
      stravaSessions: [
        {
          sport: 'run',
          date: '2026-06-23',
          durationMin: 41,
          distanceKm: 8.2,
          avgHr: 160,
          avgPaceMinPerKm: 5.1,
          startTimeLocal: '07:14',
        },
      ],
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].sources).toEqual(['whoop', 'strava']);
    expect(activities[0].detail).toContain('8.2 km');
    expect(activities[0].detail).toContain('strain 12.4');
  });

  it('shows whoop-only and strava-only when they do not overlap', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [],
      whoopWorkouts: [
        { type: 'weightlifting', durationMin: 55, strain: 14.2, avgHr: 120, maxHr: 155, calories: 320, startTimeLocal: '18:00' },
      ],
      stravaSessions: [
        {
          sport: 'ride',
          date: '2026-06-23',
          durationMin: 60,
          distanceKm: 28,
          avgSpeedKmh: 28,
          startTimeLocal: '06:30',
        },
      ],
    });

    expect(activities).toHaveLength(2);
    expect(activities.some((a) => a.sources.length === 1 && a.sources[0] === 'whoop')).toBe(true);
    expect(activities.some((a) => a.sources.length === 1 && a.sources[0] === 'strava')).toBe(true);
  });

  it('merges logged strength with overlapping whoop session', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [
        {
          workout_type: 'upper',
          total_volume_kg: 4200,
          fatigue_score: 7,
          muscle_groups_json: { chest: 0.4, shoulders: 0.3 },
          tags: [],
          raw_input_text: 'Bench 4x8 @80kg, felt heavy',
          duration_min: 52,
          started_at: '2026-06-23T18:05:00',
        },
      ],
      whoopWorkouts: [
        { type: 'weightlifting', durationMin: 55, strain: 14.2, avgHr: 120, maxHr: 155, calories: 320, startTimeLocal: '18:00' },
      ],
      stravaSessions: [],
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].id).toMatch(/^merged-lift-/);
    expect(activities[0].sources).toEqual(['logged', 'whoop']);
    expect(activities[0].detail).toContain('Bench 4x8');
    expect(activities[0].detail).toContain('WHOOP strain 14.2');
  });

  it('merges logged run with whoop and strava', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [
        {
          workout_type: 'cardio',
          total_volume_kg: 0,
          fatigue_score: 5,
          muscle_groups_json: {},
          tags: [],
          raw_input_text: '45 min easy run, legs felt good',
          duration_min: 45,
          started_at: '2026-06-23T07:10:00',
        },
      ],
      whoopWorkouts: [
        { type: 'running', durationMin: 44, strain: 11.2, avgHr: 148, maxHr: 162, calories: 420, startTimeLocal: '07:12' },
      ],
      stravaSessions: [
        {
          sport: 'run',
          date: '2026-06-23',
          durationMin: 45,
          distanceKm: 8.1,
          avgHr: 149,
          avgPaceMinPerKm: 5.5,
          startTimeLocal: '07:11',
        },
      ],
      date: '2026-06-23',
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].sources).toEqual(['logged', 'whoop', 'strava']);
    expect(activities[0].detail).toContain('easy run');
    expect(activities[0].detail).toContain('8.1 km');
    expect(activities[0].detail).toContain('strain 11.2');
  });

  it('merges logged pickleball with generic whoop activity', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [
        {
          workout_type: 'sport',
          total_volume_kg: 0,
          fatigue_score: 6,
          muscle_groups_json: {},
          tags: [],
          raw_input_text: 'pickleball 90 min, competitive, shoulder tired',
          duration_min: 90,
          started_at: '2026-06-23T16:00:00',
        },
      ],
      whoopWorkouts: [
        { type: 'activity', durationMin: 88, strain: 13.8, avgHr: 132, maxHr: 168, calories: 650, startTimeLocal: '16:05' },
      ],
      stravaSessions: [],
      date: '2026-06-23',
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].sources).toEqual(['logged', 'whoop']);
    expect(activities[0].detail).toContain('pickleball');
    expect(activities[0].detail).toContain('strain 13.8');
  });
});

describe('training history range', () => {
  it('resolves preset day windows', () => {
    const r = resolveHistoryRange('2026-06-23', { days: 7 });
    expect(r.from).toBe('2026-06-17');
    expect(r.to).toBe('2026-06-23');
  });

  it('rejects inverted custom ranges', () => {
    expect(() => resolveHistoryRange('2026-06-23', { from: '2026-06-25', to: '2026-06-20' })).toThrow();
  });
});

describe('activity wearable sync', () => {
  it('links single whoop strength session when user logs without exact time', async () => {
    const {
      findWhoopIndexForLoggedStrength,
      formatMergedStrengthDetail,
      loggedWorkoutOverlapsWhoop,
      findWhoopIndexForLoggedCardio,
      inferLoggedSport,
    } = await import('../services/activity-wearable-sync');

    const whoop = {
      type: 'weightlifting',
      durationMin: 50,
      strain: 12.1,
      avgHr: 118,
      maxHr: 150,
      calories: 280,
      startTimeLocal: '17:30',
    };

    expect(loggedWorkoutOverlapsWhoop({ workout_type: 'lift', duration_min: 48 }, whoop)).toBe(true);
    expect(findWhoopIndexForLoggedStrength({ workout_type: 'lift' }, [whoop], new Set())).toBe(0);

    const detail = formatMergedStrengthDetail(
      { workout_type: 'legs', raw_input_text: 'Squat 5x5 RPE 8, legs cooked' },
      whoop
    );
    expect(detail).toContain('Squat 5x5');
    expect(detail).toContain('strain 12.1');
  });

  it('matches cardio logs to whoop running sessions', async () => {
    const { findWhoopIndexForLoggedCardio, inferLoggedSport } = await import('../services/activity-wearable-sync');
    const whoop = {
      type: 'running',
      durationMin: 40,
      strain: 10.5,
      avgHr: 145,
      maxHr: 160,
      calories: 380,
      startTimeLocal: '06:30',
    };
    expect(inferLoggedSport({ workout_type: 'cardio', raw_input_text: 'morning jog 40 min' })).toBe('run');
    expect(
      findWhoopIndexForLoggedCardio(
        { workout_type: 'cardio', duration_min: 40, raw_input_text: 'morning jog' },
        [whoop],
        new Set()
      )
    ).toBe(0);
  });
});

describe('unified activity log', () => {
  it('formats consistent coach messages for food and workout', async () => {
    const { formatFoodLogMessage, formatWorkoutLogMessage } = await import('../services/unified-activity-log');
    expect(
      formatFoodLogMessage({
        caloriesBest: 620,
        caloriesMin: 580,
        caloriesMax: 660,
        proteinBest: 42,
        fatBest: 18,
        carbsBest: 55,
        confidence: 0.88,
      })
    ).toContain('Logged to your diary');
    expect(
      formatFoodLogMessage({
        caloriesBest: 450,
        proteinBest: 15,
        confidence: 0.3,
        assumptions: ['Unrecognized items. Generic estimate used.'],
      })
    ).toContain('placeholder');
    expect(formatWorkoutLogMessage({ fatigueScore: 7, totalVolumeKg: 4200 })).toContain('Logged workout.');
    expect(
      formatWorkoutLogMessage(
        { fatigueScore: 7, totalVolumeKg: 4200, workoutType: 'cardio' },
        { type: 'running', durationMin: 45, strain: 13.2, avgHr: 122, maxHr: 155, calories: 300, startTimeLocal: '18:00' },
        { sport: 'run', durationMin: 45, distanceKm: 8.2, startTimeLocal: '07:00' }
      )
    ).toContain('strain 13.2');
  });
});

describe('nutrition macro status', () => {
  it('marks protein behind when under pace in the afternoon', async () => {
    const { buildMacroProgress } = await import('../services/nutrition-macro-status');
    const macros = buildMacroProgress({
      caloriesEaten: 800,
      caloriesTarget: 2200,
      proteinEaten: 40,
      proteinTarget: 165,
      fatEaten: 25,
      carbsEaten: 90,
      fiberEaten: 8,
      fatTarget: 60,
      carbsTarget: 220,
      fiberTarget: 30,
      isToday: true,
      hour: 15,
    });
    const protein = macros.find((m) => m.key === 'protein');
    expect(protein?.status).toBe('behind');
    const calories = macros.find((m) => m.key === 'calories');
    expect(calories?.status).toBe('win');
  });

  it('estimates fiber higher for dal-heavy meals', async () => {
    const { estimateFiberG } = await import('../services/nutrition-macro-status');
    const fiber = estimateFiberG([
      {
        id: '1',
        mealType: 'lunch',
        loggedAt: '',
        rawInputText: null,
        source: 'chat',
        confidence: 0.9,
        assumptions: [],
        calories: 400,
        caloriesMin: 0,
        caloriesMax: 0,
        protein: 20,
        proteinMin: 0,
        proteinMax: 0,
        fat: 10,
        carbs: 45,
        items: [{ id: 'i1', displayName: 'Toor dal thick', quantityG: 200, prepState: 'cooked', calories: 200, protein: 10, fat: 5, carbs: 30, confidence: 0.9, caloriesMin: null, caloriesMax: null }],
      },
    ]);
    expect(fiber).toBeGreaterThan(5);
  });
});

describe('nutrition presets', () => {
  it('7d and 30d presets span inclusive calendar ranges', async () => {
    const { nutritionHistoryPresetDays } = await import('../services/nutrition');
    const seven = nutritionHistoryPresetDays('7d');
    const thirty = nutritionHistoryPresetDays('30d');
    expect(seven.endDate).toBe(thirty.endDate);
    const d7 = (new Date(seven.endDate + 'T12:00:00').getTime() - new Date(seven.startDate + 'T12:00:00').getTime()) / 86400000;
    const d30 = (new Date(thirty.endDate + 'T12:00:00').getTime() - new Date(thirty.startDate + 'T12:00:00').getTime()) / 86400000;
    expect(d7).toBe(6);
    expect(d30).toBe(29);
  });
});

describe('whoop strain resolve', () => {
  it('uses cycle strain only — never sums workout strains for day score', async () => {
    const { resolveDisplayStrain, sumWorkoutStrains, whoopMetricDate } = await import('../services/whoop-strain');
    expect(resolveDisplayStrain(11.4, [{ strain: 8.2 }, { strain: 4.1 }])).toBe(11.4);
    expect(resolveDisplayStrain(null, [{ strain: 8.2 }, { strain: 4.1 }])).toBeNull();
    expect(sumWorkoutStrains([{ strain: 8.2 }, { strain: 4.1 }])).toBe(12.3);
    expect(
      whoopMetricDate('2026-06-23T03:30:00.000Z', '-05:00')
    ).toBe('2026-06-22');
  });

  it('applies open cycle strain to member local today', async () => {
    const { applyOpenCycleStrainToToday, shouldImportWhoopCycleStrain } = await import('../services/whoop');
    const dayMap = new Map();
    const open = {
      id: 1,
      start: '2026-06-22T22:00:00.000Z',
      score_state: 'SCORED',
      timezone_offset: '-05:00',
      score: { strain: 9.5, kilojoule: 3000 },
    };
    expect(shouldImportWhoopCycleStrain(open)).toBe(true);
    applyOpenCycleStrainToToday(dayMap as never, [open]);
    const dates = Array.from(dayMap.keys());
    expect(dates.length).toBeGreaterThan(0);
    expect([...dayMap.values()].some((d) => d.strainScore === 9.5)).toBe(true);
  });
});

describe('whoop cycle strain import', () => {
  it('imports strain from in-progress cycles (today)', async () => {
    const {
      mergeWhoopCycleIntoDayMap,
      shouldImportWhoopCycleStrain,
    } = await import('../services/whoop');

    const inProgress = {
      id: 1,
      start: '2026-06-23T06:15:00.000Z',
      score_state: 'IN_PROGRESS',
      score: { strain: 8.4, kilojoule: 4200 },
    };

    expect(shouldImportWhoopCycleStrain(inProgress)).toBe(true);

    const dayMap = new Map<string, { date: string; strainScore?: number; recoveryScore?: number }>();
    dayMap.set('2026-06-23', { date: '2026-06-23', recoveryScore: 72 });
    mergeWhoopCycleIntoDayMap(dayMap as never, inProgress);

    expect(dayMap.get('2026-06-23')?.strainScore).toBe(8.4);
    expect(dayMap.get('2026-06-23')?.recoveryScore).toBe(72);
  });

  it('skips unscorable cycles and pending without strain', async () => {
    const { shouldImportWhoopCycleStrain } = await import('../services/whoop');

    expect(
      shouldImportWhoopCycleStrain({
        id: 2,
        start: '2026-06-23T06:15:00.000Z',
        score_state: 'UNSCORABLE',
        score: { strain: 5 },
      })
    ).toBe(false);

    expect(
      shouldImportWhoopCycleStrain({
        id: 3,
        start: '2026-06-23T06:15:00.000Z',
        score_state: 'PENDING_SCORE',
        score: {},
      })
    ).toBe(false);
  });
});

describe('recomp phase signal', () => {
  it('suggests fix protein when hit rate low', () => {
    expect(recompPhaseSignal({ weightDeltaKg: 0, strengthMaintained: true, waistDeltaCm: null, proteinHitRate: 50 })).toBe('fix_protein');
  });
});

function mockAthleteContext(): AthleteContext {
  const recommendationInput = {
    userId: 'u1',
    date: new Date('2026-06-23T12:00:00'),
    dayType: 'upper' as const,
    baseCalories: 2400,
    baseProtein: 160,
    legDayBump: 150,
    meals: [{ calories_best: 1200, protein_best: 80 }],
    soreness: { quads: 5 },
    injuries: [
      {
        bodyArea: 'achilles',
        status: 'monitor',
        restrictedMovements: ['jumping'],
        restrictedActivities: ['running'],
        painThresholdBlock: 6,
      },
    ],
    recoveryBand: 'moderate' as const,
    sleepHours: 7.2,
    hrvVsBaselinePct: -8,
    manualEnergy: 7,
    illnessFlag: false,
    weightHistory: [],
    weeklyCalorieAvgs: [],
    calorieTargetBase: 2400,
    weeklyLegVolumePercentile: 55,
    weeklyHardSessions: 2,
    legDomsHigh: false,
    yesterdayWorkoutType: 'leg',
    whoopRecoveryPct: 62,
    whoopStrainToday: 8.4,
    whoopStrain7dAvg: 11.2,
    whoopSleepScore: 78,
    restingHr: 54,
    hrvMs: 68,
    whoopConnected: true,
    stravaConnected: true,
    whoopActiveCalories: 420,
    cardio: {
      connected: true,
      lastSyncAt: null,
      todaySessions: [],
      yesterdaySessions: [],
      weekSessions: [],
      weeklyMinutes: 95,
      weeklyDistanceKm: { run: 12, ride: 0, swim: 0 },
      weeklyAvgHr: 148,
      hardSessionDays7d: 2,
      hoursSinceLastSession: 18,
      hoursSinceLastHardCardio: 20,
      lastSession: null,
      lastHardSession: null,
    },
    whoopWeek: [],
  };

  const recommendation = buildDailyRecommendation(recommendationInput);

  return {
    userId: 'u1',
    date: '2026-06-23',
    profile: {
      phase: 'recomp',
      goalNotes: 'Lean recomp, keep strength',
      constraintLabels: ['achilles_monitor'],
    },
    recommendationInput,
    recommendation,
    wearableSnapshot: {
      today: null,
      week: [],
      whoopConnected: true,
      stravaConnected: true,
      lastSyncAt: null,
      cardio: recommendationInput.cardio!,
      cardioRaw: recommendationInput.cardio!,
    },
    whoopDetail: null,
    whoopDetailYesterday: null,
    todayActivities: [],
    yesterdayActivities: [
      {
        id: 'whoop-0',
        kind: 'cardio',
        sources: ['whoop'],
        title: 'running',
        detail: '42 min',
        meta: '42 min',
        startTime: '07:15',
      },
    ],
    todayWorkouts: [],
    topSoreness: [['quads', 5]],
    activeInjuries: [{ body_area: 'achilles', status: 'monitor' }],
    facts: {
      date: '2026-06-23',
      dayType: 'upper',
      illnessFlag: false,
      manualEnergy: 7,
      nutrition: {
        caloriesEaten: 1200,
        caloriesTarget: 2400,
        caloriesRemaining: 1200,
        proteinEaten: 80,
        proteinTarget: 160,
        proteinRemaining: 80,
        fatEaten: 40,
        carbsEaten: 120,
        mealCount: 1,
      },
      recovery: {
        band: 'moderate',
        sleepHours: 7.2,
        whoopRecoveryPct: 62,
        whoopSleepScore: 78,
        hrvMs: 68,
        hrvVsBaselinePct: -8,
        restingHr: 54,
      },
      load: {
        strainToday: 8.4,
        strain7dAvg: 11.2,
        weeklyHardDays: 2,
        weeklyCardioMinutes: 95,
        weeklyRunKm: 12,
        weeklyRideKm: 0,
        legStrainPercentile: 55,
        activeCalories: 420,
      },
      weight: { latestKg: 80, trendKgPerWeek: -0.2 },
      wearable: { whoopConnected: true, stravaConnected: true, lastSyncAt: null },
      rules: recommendation.rules,
      recommendations: {
        workout: recommendation.workoutRecommendation,
        cardio: recommendation.cardioRecommendation,
        recovery: recommendation.recoveryRecommendation,
      },
      calorieAdjustmentReason: null,
      confidence: { foodToday: 0.8, soreness: 0.95, overall: 0.85 },
    },
    narrative: {
      athleteProfile: 'Phase: recomp',
      nutrition: 'Eaten 1200/2400 kcal',
      whoop: 'Recovery: 62%',
      strava: 'Connected',
      activities: 'Yesterday: running',
      trainingLoad: 'Recovery band: moderate',
      soreness: 'quads 5/10',
      injuries: 'achilles (monitor)',
      rulesVerdict: 'Decision: allowed',
      recommendations: 'Workout: proceed',
    },
    citeableNumbers: {
      calories_eaten: 1200,
      whoop_recovery_pct: 62,
      weekly_cardio_minutes: 95,
    },
    overlays: {
      userQuery: 'Should I run today?',
      requestType: 'activity_clearance',
      activity: 'running',
      memoryContext: 'Carry-forward: protect achilles',
    },
  };
}

describe('athlete context', () => {
  it('formats unified chat prompt with profile, injuries, and memory', () => {
    const ctx = mockAthleteContext();
    const prompt = formatAthleteContextForChat(ctx);
    expect(prompt).toContain('## Athlete profile');
    expect(prompt).toContain('achilles');
    expect(prompt).toContain('Carry-forward: protect achilles');
    expect(prompt).toContain('weekly_cardio_minutes: 95');
  });

  it('maps to coach brief with activities in training load', () => {
    const brief = athleteContextToCoachBrief(mockAthleteContext());
    expect(brief.trainingLoad).toContain('Yesterday');
    expect(brief.injuries).toContain('achilles');
  });

  it('formats today LLM context from unified athlete context', () => {
    const ctx = mockAthleteContext();
    const text = formatAthleteContextForToday(ctx, {
      headline: 'Recovery 62%. Easy run OK.',
      verdict: 'allowed_with_limits',
      insights: [{ type: 'cap', text: 'Cap run intensity' }],
      cardioGoalMinutes: 150,
    });
    expect(text).toContain('Verdict: allowed_with_limits');
    expect(text).toContain('running');
    expect(text).toContain('Cap run intensity');
  });

  it('includes recent decisions and progression in chat prompt', () => {
    const ctx = mockAthleteContext();
    ctx.narrative.recentDecisions = '- 2026-06-21: activity_clearance · "Easy run OK"';
    ctx.narrative.progression = 'Leg day volume +8% vs last session';
    const prompt = formatAthleteContextForChat(ctx);
    expect(prompt).toContain('## Recent coach decisions');
    expect(prompt).toContain('Easy run OK');
    expect(prompt).toContain('## Latest lift progression');
    expect(prompt).toContain('+8%');
  });

  it('formats weekly review context from athlete context + metrics', () => {
    const ctx = mockAthleteContext();
    const text = formatAthleteContextForWeekly(ctx, {
      weightDeltaKg: -0.3,
      proteinHitRate: 71,
      proteinHitDays: 5,
      weeklyCalorieAvg: 2100,
      calorieTargetAvg: 2150,
      whoopRecoveryAvg: 64,
      whoopStrainAvg: 12,
      phaseSignal: 'on_track',
    });
    expect(text).toContain('## Week metrics');
    expect(text).toContain('achilles');
    expect(text).toContain('Protein hit rate: 71%');
  });
});

describe('today brief cache fingerprint', () => {
  it('changes when meal count changes', () => {
    const ctx = mockAthleteContext();
    const base = buildTodayBriefFingerprint(ctx, { verdict: 'allowed', insights: [] });
    ctx.facts.nutrition.mealCount = 3;
    const changed = buildTodayBriefFingerprint(ctx, { verdict: 'allowed', insights: [] });
    expect(changed).not.toBe(base);
  });
});

describe('coach decision history', () => {
  it('formats recent decisions for LLM', () => {
    const text = formatRecentDecisionsForLlm([
      {
        logDate: '2026-06-21',
        requestType: 'activity_clearance',
        userQuery: 'Can I run?',
        decision: 'allowed',
        headline: 'Easy run OK',
      },
    ]);
    expect(text).toContain('activity_clearance');
    expect(text).toContain('Easy run OK');
  });
});

describe('workout progression', () => {
  it('formats volume delta vs previous session', () => {
    const note = formatProgressionNote(
      'leg_day',
      compareProgression(
        {
          exercises: [],
          workoutType: 'leg_day',
          tags: [],
          totalVolumeKg: 5400,
          fatigueScore: 6,
          muscleGroups: {},
          rpeSessionAvg: null,
          needsClarification: [],
        },
        {
          exercises: [],
          workoutType: 'leg_day',
          tags: [],
          totalVolumeKg: 5000,
          fatigueScore: 5,
          muscleGroups: {},
          rpeSessionAvg: null,
          needsClarification: [],
        }
      )
    );
    expect(note).toContain('8');
  });

  it('compares per-exercise volume deltas', () => {
    const session = {
      exercises: [
        {
          name: 'bench press',
          canonicalId: 'bench_press',
          muscleGroups: ['chest'],
          fatigueWeight: 1.5,
          sets: [{ reps: 8, loadKg: 90 }],
        },
      ],
      workoutType: 'lift' as const,
      tags: [],
      totalVolumeKg: 720,
      fatigueScore: 6,
      muscleGroups: {},
      rpeSessionAvg: null,
      needsClarification: [],
    };
    const previous = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          sets: [{ reps: 8, loadKg: 80 }],
        },
      ],
      totalVolumeKg: 640,
    };
    const rows = compareExerciseProgression(session, previous);
    expect(rows[0]?.name).toBe('bench press');
    expect(rows[0]?.volumeDeltaPct).toBe(13);
    expect(formatExerciseProgressionNotes(rows)[0]).toContain('bench press');
  });
});

describe('injury update parser', () => {
  it('parses resolved shoulder injury', () => {
    const parsed = parseInjuryUpdate('My shoulder pain is resolved now');
    expect(parsed?.bodyArea).toBe('shoulder');
    expect(parsed?.status).toBe('resolved');
  });

  it('parses active achilles flare', () => {
    const parsed = parseInjuryUpdate('Achilles is flared up badly today');
    expect(parsed?.bodyArea).toBe('achilles');
    expect(parsed?.status).toBe('active');
  });

  it('returns clarification when body area missing', () => {
    expect(parseInjuryUpdate('I have some pain today')).toBeNull();
    expect(injuryClarificationMessage()).toContain('shoulder');
  });
});

describe('weekly review chat', () => {
  it('formats review with approve hint and actions', () => {
    const review = {
      metrics: { weekStartDate: '2026-06-16' },
      narrative: {
        summary: 'Solid week.',
        wins: ['Protein hit 5 days'],
        leaks: [],
        adjustment: 'Trim 100 kcal',
        proposedCalorieChange: -100,
      },
    };
    const text = formatWeeklyReviewChatResponse(review);
    expect(text).toContain('approve adjustment');
    expect(weeklyReviewChatActions(review)).toHaveLength(1);
  });
});

describe('coach memory display', () => {
  it('prefers carry-forward for Today snippet', () => {
    const line = pickDisplayMemoryLine({
      rollingSummary: 'Long summary',
      preferences: [],
      carryForward: ['Protect achilles on runs'],
      openLoops: [],
      lastWeekStart: null,
      lastWeeklySummary: null,
    });
    expect(line).toBe('Protect achilles on runs');
  });
});

describe('energy balance', () => {
  it('computes deficit and cut-phase coaching', () => {
    const result = computeEnergyBalance({
      caloriesEaten: 1680,
      caloriesTarget: 2200,
      whoopBurnKcal: 2100,
      whoopConnected: true,
      phase: 'cut',
      proteinEaten: 165,
      proteinTarget: 180,
    });
    expect(result.netKcal).toBe(-420);
    expect(result.band).toBe('deficit');
    expect(result.burnedPct).toBeGreaterThan(result.eatenPct!);
    expect(result.detail).toMatch(/fat loss/i);
  });

  it('flags lean-bulk surplus coaching', () => {
    const result = computeEnergyBalance({
      caloriesEaten: 2900,
      caloriesTarget: 2600,
      whoopBurnKcal: 2450,
      whoopConnected: true,
      phase: 'lean_bulk',
      proteinEaten: 190,
      proteinTarget: 175,
    });
    expect(result.netKcal).toBe(450);
    expect(result.band).toBe('surplus');
    expect(result.tone).toBe('positive');
  });

  it('handles missing WHOOP burn', () => {
    const result = computeEnergyBalance({
      caloriesEaten: 1200,
      caloriesTarget: 2200,
      whoopBurnKcal: null,
      whoopConnected: false,
      phase: 'cut',
      proteinEaten: 90,
      proteinTarget: 180,
      currentWeightKg: 82,
      targetWeightKg: 75,
      targetDate: '2026-09-01',
    });
    expect(result.netKcal).toBeNull();
    expect(result.headline).toContain('Connect WHOOP');
    expect(result.goal?.requiredEnergyDeltaKcal).toBeGreaterThan(0);
    expect(result.goal?.burnTargetKcal).toBeGreaterThan(result.caloriesTarget);
  });
});

describe('goal energy plan', () => {
  it('computes dated fat-loss deficit and burn target', () => {
    const plan = computeGoalEnergyPlan({
      today: '2026-06-21',
      phase: 'cut',
      currentWeightKg: 80,
      targetWeightKg: 75,
      targetDate: '2026-08-21',
      caloriesTarget: 2100,
      caloriesEaten: 1800,
      whoopBurnKcal: 2400,
    });
    expect(plan).not.toBeNull();
    expect(plan!.direction).toBe('lose');
    expect(plan!.requiredEnergyDeltaKcal).toBeGreaterThanOrEqual(200);
    expect(plan!.burnTargetKcal).toBe(plan!.requiredEnergyDeltaKcal + 2100);
    expect(plan!.maxEatKcal).toBe(2400 - plan!.requiredEnergyDeltaKcal);
    expect(plan!.actualEnergyDeltaKcal).toBe(600);
  });

  it('flags behind pace when deficit is too small', () => {
    const plan = computeGoalEnergyPlan({
      today: '2026-06-21',
      phase: 'cut',
      currentWeightKg: 80,
      targetWeightKg: 75,
      targetDate: '2026-08-21',
      caloriesTarget: 2100,
      caloriesEaten: 2300,
      whoopBurnKcal: 2400,
    });
    expect(plan!.onTrack).toBe(false);
    expect(plan!.gapKcal).toBeGreaterThan(0);
  });
});
