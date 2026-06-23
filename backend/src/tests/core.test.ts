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
import { classifyIntent } from '../services/context-packet';
import { parseSorenessText } from '../services/soreness-parser';
import { enrichWorkoutSession } from '../services/workout-parser';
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
  it('blocks pickleball on high leg DOMS', () => {
    const result = evaluateRules({
      activity: 'pickleball',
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

    expect(result.decision).toBe('allowed_with_limits');
    expect(result.rulesFired).toContain('M001');
    expect(result.softCaps).toContain('duration_30_min');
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
});

describe('intent classification', () => {
  it('detects pickleball clearance', () => {
    expect(classifyIntent('Can I play pickleball today?').type).toBe('activity_clearance');
    expect(classifyIntent('Can I play pickleball today?').activity).toBe('pickleball');
  });

  it('detects nutrition status', () => {
    expect(classifyIntent('How many calories left today?').type).toBe('nutrition_status');
  });

  it('detects soreness logging before workout logging', () => {
    expect(classifyIntent('Quads are pretty sore today, about 6/10').type).toBe('soreness_log');
    expect(classifyIntent('Leg day squats 4x8 at 100kg').type).toBe('workout_log');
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
    expect(formatFoodLogMessage({ caloriesBest: 620, proteinBest: 42, confidence: 0.88 })).toContain('Logged meal:');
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
