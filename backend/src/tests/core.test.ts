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
import { enrichWorkoutSession } from '../services/workout-parser';
import { validateCoachOutput } from '../validators/coach-output';
import { isHardCardioSession, formatCardioSummary } from '../services/cardio-context';
import {
  countDedupedHardDays,
  dedupeCardioWithWhoop,
  sessionOverlapsWhoopWorkout,
} from '../services/wearable-dedup';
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
      training: { yesterdayType: null, hoursSinceLegDay: null, legVolumePercentile: null, last48hHighImpact: false, weeklyHardSessions: 0 },
      injuries: [],
      rulesResult: { decision: 'allowed', hardBlocks: [], softCaps: [], warnings: [], suggestions: [], rulesFired: [] },
      computedNumbers: { ONLY_FROM_DB: true },
      confidence: { overall: 0.9, foodToday: 0.8, soreness: 0.9 },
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

describe('recomp phase signal', () => {
  it('suggests fix protein when hit rate low', () => {
    expect(recompPhaseSignal({ weightDeltaKg: 0, strengthMaintained: true, waistDeltaCm: null, proteinHitRate: 50 })).toBe('fix_protein');
  });
});
