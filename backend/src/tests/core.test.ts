import { describe, it, expect } from 'vitest';
import {
  mifflinStJeorTdee,
  proteinTarget,
  sevenDayAverage,
  computeMacrosForQuantity,
  computeRecoveryBand,
  recompPhaseSignal,
} from '../services/calculations';
import { buildDailyRecommendation } from '../services/recommendation-engine';
import { enrichWorkoutSession } from '../services/workout-parser';
import { getSeedExerciseLibraryMap } from '../services/exercise-library';
import { formatCoachResponse } from '../services/coach';
import { validateCoachOutput, type CoachValidationContext } from '../validators/coach-output';
import { isHardCardioSession, formatCardioSummary, formatCardioSessionForLlm } from '../services/cardio-context';
import {
  aggregateRunningStats,
  aggregateModalityStats,
  buildRunningPrs,
  buildProgressInsight,
  buildProgressChips,
  buildRunningInsights,
  buildWeeklyRunningInsights,
  buildMonthlyRunningInsights,
  pickRollingWeeks,
  describeFourWeekVolumeTrend,
  buildNextRunAction,
  buildWeekOverWeek,
  buildWeekOverWeekForModality,
  buildWeeklyRunningVolume,
  attachWeekActivities,
  findBestPaceRun,
  findLongestRun,
  findSimilarPriorRun,
  mergeRunningSources,
} from '../services/running-dashboard';
import { buildDeterministicRunningNarrative } from '../services/running-insights-llm';
import { buildWeeklyLlmContext } from '../services/llm-coach-context';
import {
  buildCardioFromWhoopWorkouts,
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
import { parseInjuryUpdateStructured, injuryClarificationMessage } from '../services/injury-update';
import { compareProgression, formatProgressionNote, compareExerciseProgression, formatExerciseProgressionNotes } from '../services/workout-parser';
import { formatWeeklyReviewChatResponse, weeklyReviewChatActions } from '../services/weekly-review-chat';
import { pickDisplayMemoryLine } from '../services/coach-memory';
import { computeEnergyBalance } from '../services/energy-balance';
import { computeGoalEnergyPlan } from '../services/goal-energy-plan';
import type { CardioSession, CardioSnapshot } from '@ai-fitness-os/shared';
import type { WhoopWorkoutDetail } from '../services/whoop-detail';

function whoopWorkout(
  partial: Partial<WhoopWorkoutDetail> & Pick<WhoopWorkoutDetail, 'type' | 'durationMin'>
): WhoopWorkoutDetail {
  return {
    strain: null,
    avgHr: null,
    maxHr: null,
    calories: null,
    startAt: null,
    startTimeLocal: null,
    distanceKm: null,
    zoneDurations: null,
    whoopId: null,
    ...partial,
  };
}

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

describe('recommendation engine', () => {
  it('uses profile base calories on leg day (no automatic calorie bump)', () => {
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

    expect(rec.targets.caloriesKcal).toBe(2150);
    expect(rec.targets.proteinG).toBe(175);
  });

  it('legacy rest log with green WHOOP coaches as train day', () => {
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

    expect(rec.trainingPosture).toBe('push');
    expect(rec.signals.readiness).toBe('push');
    expect(rec.todayCoaching.toLowerCase()).toContain('readiness: push');
  });

  it('scheduled rest with yellow WHOOP stays active recovery', () => {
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
      whoopRecoveryPct: 52,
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
    expect(rec.signals.readiness).toBe('cap');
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
    expect(rec.signals.readiness).toBe('push');
  });
});

describe('soreness structured payload', () => {
  it('parses valid soreness log entries', async () => {
    const { parseSorenessStructured } = await import('../services/soreness-parser');
    const result = parseSorenessStructured({
      entries: [
        { muscle_group: 'quads', score: 7, pain_vs_soreness: 'sore' },
        { muscle_group: 'adductors', score: 5, pain_vs_soreness: 'sore' },
      ],
      needs_clarification: [],
    });
    expect(result?.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ muscleGroup: 'quads', score: 7 }),
        expect.objectContaining({ muscleGroup: 'adductors', score: 5 }),
      ])
    );
  });

  it('parses pain entries', async () => {
    const { parseSorenessStructured } = await import('../services/soreness-parser');
    const result = parseSorenessStructured({
      entries: [{ muscle_group: 'achilles', score: 5, pain_vs_soreness: 'pain' }],
      needs_clarification: [],
    });
    expect(result?.entries).toEqual(
      expect.arrayContaining([expect.objectContaining({ muscleGroup: 'achilles', score: 5, painVsSoreness: 'pain' })])
    );
  });
});

describe('workout parser enrichment', () => {
  it('tags high leg volume', () => {
    const library = getSeedExerciseLibraryMap();
    const session = enrichWorkoutSession({
      exercises: [{
        name: 'squat',
        canonicalId: 'back_squat',
        muscleGroups: ['quads', 'glutes'],
        sets: Array.from({ length: 4 }, () => ({ reps: 8, loadKg: 100, rpe: 8 })),
      }, {
        name: 'leg press',
        canonicalId: 'leg_press',
        muscleGroups: ['quads'],
        sets: Array.from({ length: 3 }, () => ({ reps: 12, loadKg: 200 })),
      }],
      needsClarification: [],
    }, library);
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
    const context: CoachValidationContext = {
      calories: { eaten: 1240, target: 2150, remaining: 910 },
      protein: { eaten: 98, target: 165, remaining: 67 },
      confidenceOverall: 0.9,
      citeableNumbers: {
        calories_remaining: 910,
        calories_eaten: 1240,
        calories_target: 2150,
        protein_remaining: 67,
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

describe('running dashboard', () => {
  const runs = [
    {
      sport: 'run',
      date: '2026-06-20',
      durationMin: 50,
      distanceKm: 10,
      avgPaceMinPerKm: 5.0,
      avgHr: 155,
      elevationM: 80,
      name: 'Long run',
    },
    {
      sport: 'run',
      date: '2026-06-22',
      durationMin: 25,
      distanceKm: 5.2,
      avgPaceMinPerKm: 4.8,
      avgHr: 168,
      elevationM: 20,
      name: 'Tempo',
    },
    {
      sport: 'run',
      date: '2026-06-15',
      durationMin: 35,
      distanceKm: 6,
      avgPaceMinPerKm: 5.8,
      avgHr: 142,
      elevationM: 40,
      name: 'Easy',
    },
  ];

  it('aggregates period stats and highlights', () => {
    const stats = aggregateRunningStats(runs);
    expect(stats.runs).toBe(3);
    expect(stats.distanceKm).toBe(21.2);
    expect(stats.movingMin).toBe(110);
    expect(stats.avgPaceMinPerKm).toBeCloseTo(5.2, 1);
    expect(stats.avgHr).toBe(154);
    expect(findBestPaceRun(runs)?.name).toBe('Tempo');
    expect(findLongestRun(runs)?.distanceKm).toBe(10);
  });

  it('builds weekly volume buckets with week-over-week deltas', () => {
    const weeks = buildWeeklyRunningVolume(runs, 4, '2026-06-22');
    expect(weeks).toHaveLength(4);
    const active = weeks.filter((w) => w.runs > 0);
    expect(active.length).toBeGreaterThan(0);
    expect(active.some((w) => w.distanceKm >= 10)).toBe(true);
    const withDelta = weeks.filter((w) => w.distanceDeltaKm != null);
    expect(withDelta.length).toBeGreaterThan(0);
  });

  it('computes week-over-week deltas', () => {
    const thisWeek = aggregateRunningStats(runs.filter((r) => r.date >= '2026-06-16'));
    const lastWeek = aggregateRunningStats(runs.filter((r) => r.date < '2026-06-16'));
    const wow = buildWeekOverWeek(thisWeek, lastWeek);
    expect(wow.runsDelta).toBeGreaterThanOrEqual(0);
    expect(wow.distanceKmDelta).toBeDefined();
  });

  it('merges whoop into overlapping strava runs', () => {
    const strava = [
      {
        sport: 'run',
        date: '2026-06-22',
        durationMin: 40,
        distanceKm: 8,
        avgPaceMinPerKm: 5,
        startTimeLocal: '07:00',
      },
    ];
    const whoop = [
      {
        sport: 'running',
        date: '2026-06-22',
        durationMin: 42,
        distanceKm: null,
        calories: 400,
        avgHr: 155,
        sources: ['whoop'] as Array<'strava' | 'whoop'>,
        activityKind: 'run' as const,
        whoopStrain: 12,
        startTimeLocal: '07:05',
      },
    ];
    const merged = mergeRunningSources(strava, whoop);
    expect(merged).toHaveLength(1);
    expect(merged[0].sources).toEqual(['strava', 'whoop']);
    expect(merged[0].whoopStrain).toBe(12);
  });

  it('finds similar prior run for pace comparison', () => {
    const history = [
      {
        sport: 'run',
        date: '2026-06-15',
        durationMin: 50,
        distanceKm: 10,
        avgPaceMinPerKm: 5.0,
        avgHr: 150,
        sources: ['strava'] as Array<'strava' | 'whoop'>,
        activityKind: 'run' as const,
        startTimeLocal: '08:00',
      },
      {
        sport: 'run',
        date: '2026-06-22',
        durationMin: 48,
        distanceKm: 10.2,
        avgPaceMinPerKm: 4.7,
        avgHr: 148,
        sources: ['strava'] as Array<'strava' | 'whoop'>,
        activityKind: 'run' as const,
        startTimeLocal: '08:00',
      },
    ];
    const prior = findSimilarPriorRun(history[1], history);
    expect(prior?.date).toBe('2026-06-15');
  });

  it('builds progress chips and next run action', () => {
    const thisWeekRuns = runs.filter((r) => r.date >= '2026-06-16');
    const lastWeekRuns = runs.filter((r) => r.date < '2026-06-16');
    const thisWeekRun = aggregateModalityStats(thisWeekRuns, 'run');
    const lastWeekRun = aggregateModalityStats(lastWeekRuns, 'run');
    const thisWeekWalk = aggregateModalityStats(thisWeekRuns, 'walk');
    const wowRun = buildWeekOverWeekForModality(thisWeekRun, lastWeekRun);
    const weeklyTarget = {
      minutesGoal: 300,
      distanceKmGoal: 20,
      minutesRemaining: 180,
      distanceKmRemaining: 8,
      minutesGoalNote: 'Baseline from profile sports',
      distanceKmGoalNote: 'Your 4-week run average',
    };
    const chips = buildProgressChips({
      thisWeekRun,
      thisWeekWalk,
      lastWeekRun,
      wowRun,
      weeklyTarget,
      thisWeekMovingMinTotal: aggregateRunningStats(thisWeekRuns).movingMin,
      recoveryBand: 'good',
    });
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.some((c) => c.label.includes('min'))).toBe(true);

    const next = buildNextRunAction({
      readiness: 'push',
      loadCaution: false,
      recoveryBand: 'good',
      weeklyTarget,
      ranToday: false,
    });
    expect(next.kind).toBe('easy');

    const rest = buildNextRunAction({
      readiness: 'recover',
      loadCaution: true,
      recoveryBand: 'poor',
      weeklyTarget,
      ranToday: false,
    });
    expect(rest.kind).toBe('rest');
  });

  it('builds weekly and monthly running insights', () => {
    const thisWeekRuns = runs.filter((r) => r.date >= '2026-06-16');
    const lastWeekRuns = runs.filter((r) => r.date < '2026-06-16');
    const thisWeekRun = aggregateModalityStats(thisWeekRuns, 'run');
    const lastWeekRun = aggregateModalityStats(lastWeekRuns, 'run');
    const thisWeekWalk = aggregateModalityStats(thisWeekRuns, 'walk');
    const wowRun = buildWeekOverWeekForModality(thisWeekRun, lastWeekRun);
    const weeklyVolume = buildWeeklyRunningVolume(runs, 8, '2026-06-22');
    const weeklyTarget = {
      minutesGoal: 300,
      distanceKmGoal: 20,
      minutesRemaining: 180,
      distanceKmRemaining: 8,
      minutesGoalNote: 'Baseline from profile sports',
      distanceKmGoalNote: 'Your 4-week run average',
    };

    const weekly = buildWeeklyRunningInsights({
      thisWeekRun,
      thisWeekWalk,
      lastWeekRun,
      wowRun,
      weeklyTarget,
      thisWeekMovingMinTotal: aggregateRunningStats(thisWeekRuns).movingMin,
      fourWeekAvgDistanceKm: 18,
      weeklyVolume,
      currentWeekStart: '2026-06-16',
      recoveryBand: 'good',
      loadCaution: false,
    });
    expect(weekly.length).toBeGreaterThanOrEqual(3);
    expect(weekly.some((i) => i.category === 'distance')).toBe(true);
    expect(weekly.some((i) => i.metric.includes('3-wk') || i.body.includes('4 wk') || i.body.includes('4-week'))).toBe(
      true
    );
    expect(weekly.every((i) => i.body.length > 20)).toBe(true);

    const monthly = buildMonthlyRunningInsights(weeklyVolume, '2026-06-16');
    expect(monthly.length).toBeGreaterThanOrEqual(2);

    const bundle = buildRunningInsights({
      thisWeekRun,
      thisWeekWalk,
      lastWeekRun,
      wowRun,
      weeklyTarget,
      thisWeekMovingMinTotal: aggregateRunningStats(thisWeekRuns).movingMin,
      fourWeekAvgDistanceKm: 18,
      weeklyVolume,
      currentWeekStart: '2026-06-16',
      recoveryBand: 'good',
    });
    expect(bundle.weekly.length).toBeGreaterThan(0);
    expect(bundle.monthly.length).toBeGreaterThan(0);
    expect(bundle.weeklyNarrative).toBeNull();
    expect(bundle.monthlyNarrative).toBeNull();
  });

  it('pickRollingWeeks returns current week plus prior three', () => {
    const weeklyVolume = buildWeeklyRunningVolume(runs, 8, '2026-06-22');
    const currentWeek = weeklyVolume[weeklyVolume.length - 1]!.weekStart;
    const rolling = pickRollingWeeks(weeklyVolume, currentWeek, 4);
    expect(rolling.length).toBeLessThanOrEqual(4);
    expect(rolling[rolling.length - 1]?.weekStart).toBe(currentWeek);
    const trend = describeFourWeekVolumeTrend(rolling);
    expect(['rising', 'falling', 'steady', 'mixed']).toContain(trend);
  });

  it('builds deterministic running narrative fallback', () => {
    const narrative = buildDeterministicRunningNarrative('weekly', [
      {
        category: 'distance',
        title: 'Run volume',
        metric: '12 km',
        body: 'Volume is up versus your 3-week average.',
        tone: 'positive',
      },
    ]);
    expect(narrative?.headline).toContain('Run volume');
    expect(narrative?.source).toBe('rules');
  });

  it('builds PRs including duration fallback', () => {
    const prs = buildRunningPrs(runs);
    expect(prs.bestPace?.paceMinPerKm).toBeCloseTo(4.8, 1);
    expect(prs.longestRun?.distanceKm).toBe(10);
    expect(prs.longestDuration?.durationMin).toBe(50);

    const whoopOnly = buildRunningPrs([
      { sport: 'run', date: '2026-06-20', durationMin: 45, distanceKm: null, avgPaceMinPerKm: null },
    ]);
    expect(whoopOnly.bestPace).toBeNull();
    expect(whoopOnly.longestRun).toBeNull();
    expect(whoopOnly.longestDuration?.durationMin).toBe(45);
  });

  it('builds elevation PR from runs with gain', () => {
    const hilly = [
      ...runs,
      {
        sport: 'run',
        date: '2026-06-20',
        durationMin: 55,
        distanceKm: 12,
        avgPaceMinPerKm: 4.6,
        elevationM: 420,
        name: 'Hill repeat',
      },
    ];
    const prs = buildRunningPrs(hilly);
    expect(prs.mostElevation?.elevationM).toBe(420);
    expect(prs.mostElevation?.name).toBe('Hill repeat');
  });

  it('splits weekly volume into run and walk', () => {
    const mixed = [
      { sport: 'run', date: '2026-06-17', durationMin: 40, distanceKm: 8, avgPaceMinPerKm: 5 },
      { sport: 'walk', date: '2026-06-18', durationMin: 60, distanceKm: 5, avgPaceMinPerKm: 12 },
    ];
    const weeks = buildWeeklyRunningVolume(mixed, 2, '2026-06-22');
    const active = weeks.find((w) => w.run.sessions > 0 || w.walk.sessions > 0);
    expect(active?.run.sessions).toBe(1);
    expect(active?.run.distanceKm).toBe(8);
    expect(active?.walk.sessions).toBe(1);
    expect(active?.walk.distanceKm).toBe(5);
    expect(aggregateModalityStats(mixed, 'walk').movingMin).toBe(60);
  });

  it('attaches activities to weekly buckets by week start', () => {
    const runs = [
      {
        sport: 'run',
        date: '2026-06-17',
        durationMin: 40,
        distanceKm: 8,
        sources: ['strava'] as Array<'strava' | 'whoop'>,
        activityKind: 'run' as const,
      },
      {
        sport: 'walk',
        date: '2026-06-18',
        durationMin: 60,
        distanceKm: 5,
        sources: ['strava'] as Array<'strava' | 'whoop'>,
        activityKind: 'walk' as const,
      },
    ];
    const weeks = attachWeekActivities(buildWeeklyRunningVolume(runs, 2, '2026-06-22'), runs);
    const active = weeks.find((w) => w.activities.length > 0);
    expect(active?.activities).toHaveLength(2);
    expect(active?.activities.map((a) => a.activityKind).sort()).toEqual(['run', 'walk']);
  });
});

describe('llm coach context', () => {
  it('builds readable weekly metrics brief', () => {
    const msg = buildWeeklyLlmContext({
      weightDeltaKg: -0.3,
      weeklyCalorieAvg: 2100,
      calorieTargetAvg: 2150,
      proteinHitRate: 71,
      proteinHitDays: 5,
      whoopRecoveryAvg: 64,
      whoopStrainAvg: 12,
      phaseSignal: 'on_track',
    });
    expect(msg).toContain('## Week metrics');
    expect(msg).toContain('Protein hit rate: 71%');
    expect(msg).toContain('protein_hit_rate: 71');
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
    expect(deduped.overlapMinutesWithWhoop).toBe(41);
    expect(deduped.weeklyMinutes).toBe(101);
    expect(countDedupedHardDays([{ metricDate: '2026-06-22', source: 'whoop', strainScore: 15 }], deduped)).toBe(1);
  });

  it('excludes whoop walk detections when strava is connected', () => {
    const cardio: CardioSnapshot = {
      connected: true,
      lastSyncAt: null,
      todaySessions: [],
      yesterdaySessions: [],
      weekSessions: [
        { sport: 'run', date: '2026-06-22', durationMin: 40, distanceKm: 8 },
      ],
      weeklyMinutes: 40,
      weeklyDistanceKm: { run: 8, ride: 0, swim: 0 },
      weeklyAvgHr: null,
      hardSessionDays7d: 0,
      hoursSinceLastSession: null,
      hoursSinceLastHardCardio: null,
      lastSession: null,
      lastHardSession: null,
    };

    const deduped = dedupeCardioWithWhoop(
      cardio,
      [],
      {
        '2026-06-22': [
          { type: 'running', durationMin: 40 },
          { type: 'walking', durationMin: 180 },
          { type: 'walking', durationMin: 120 },
        ],
      },
      '2026-06-22'
    );

    expect(deduped.weeklyMinutes).toBe(40);
    expect(deduped.overlapMinutesWithWhoop).toBe(40);
  });

  it('builds weekly cardio from whoop when strava is not connected', () => {
    const snap = buildCardioFromWhoopWorkouts(
      {
        '2026-06-22': [
          { type: 'running', durationMin: 35 },
          { type: 'walking', durationMin: 25 },
        ],
      },
      '2026-06-22'
    );
    expect(snap.weeklyMinutes).toBe(60);
    expect(snap.weekSessions).toHaveLength(2);
  });

  it('uses min duration when strava and whoop overlap', () => {
    const cardio: CardioSnapshot = {
      connected: true,
      lastSyncAt: null,
      todaySessions: [],
      yesterdaySessions: [],
      weekSessions: [{ sport: 'run', date: '2026-06-22', durationMin: 40 }],
      weeklyMinutes: 40,
      weeklyDistanceKm: { run: 0, ride: 0, swim: 0 },
      weeklyAvgHr: null,
      hardSessionDays7d: 0,
      hoursSinceLastSession: null,
      hoursSinceLastHardCardio: null,
      lastSession: null,
      lastHardSession: null,
    };

    const deduped = dedupeCardioWithWhoop(
      cardio,
      [],
      { '2026-06-22': [{ type: 'running', durationMin: 35 }] },
      '2026-06-22'
    );

    expect(deduped.overlapMinutesWithWhoop).toBe(35);
    expect(deduped.weeklyMinutes).toBe(35);
  });
});

describe('hr zones', () => {
  it('parses WHOOP zone_durations and buckets Z1-3 vs Z4-5', async () => {
    const { parseWhoopZoneDurations, zonesToBuckets, getWhoopHrZonesSummary } = await import(
      '../services/hr-zones'
    );
    const zones = parseWhoopZoneDurations({
      zone_one_milli: 1_800_000,
      zone_two_milli: 600_000,
      zone_four_milli: 900_000,
      zone_five_milli: 300_000,
    });
    expect(zones).not.toBeNull();
    expect(zonesToBuckets(zones!)).toEqual({ zone1to3Min: 40, zone4to5Min: 20 });

    const summary = getWhoopHrZonesSummary(
      '2026-06-23',
      {
        '2026-06-23': [
          {
            type: 'walking',
            durationMin: 35,
            zoneDurations: zones!,
          },
        ],
      },
      true
    );
    expect(summary.today).toEqual({ zone1to3Min: 40, zone4to5Min: 20 });
    expect(summary.week).toEqual({ zone1to3Min: 40, zone4to5Min: 20 });
  });
});

describe('today activities', () => {
  it('merges overlapping whoop and strava into one row', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [],
      whoopWorkouts: [
        whoopWorkout({ type: 'running', durationMin: 42, strain: 12.4, avgHr: 158, maxHr: 172, calories: 480, startTimeLocal: '07:15' }),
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
        whoopWorkout({ type: 'weightlifting', durationMin: 55, strain: 14.2, avgHr: 120, maxHr: 155, calories: 320, startTimeLocal: '18:00' }),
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
        whoopWorkout({ type: 'weightlifting', durationMin: 55, strain: 14.2, avgHr: 120, maxHr: 155, calories: 320, startTimeLocal: '18:00' }),
      ],
      stravaSessions: [],
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].id.startsWith('merged-lift-')).toBe(true);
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
        whoopWorkout({ type: 'running', durationMin: 44, strain: 11.2, avgHr: 148, maxHr: 162, calories: 420, startTimeLocal: '07:12' }),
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
        whoopWorkout({ type: 'activity', durationMin: 88, strain: 13.8, avgHr: 132, maxHr: 168, calories: 650, startTimeLocal: '16:05' }),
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

describe('training weekly activity dedupe', () => {
  it('keeps merged-cardio over overlapping whoop-only row', async () => {
    const { dedupeTrainingWeeklyActivities } = await import('../services/training-strength-dashboard');
    const result = dedupeTrainingWeeklyActivities(
      [
        {
          id: 'merged-cardio-0-w-1-s-1',
          kind: 'cardio',
          sources: ['logged'],
          title: 'sport',
          detail: 'pickleball 90 min',
          meta: '90 min',
          startTime: '16:00',
          caloriesKcal: null,
        },
        {
          id: 'whoop-0',
          kind: 'cardio',
          sources: ['whoop'],
          title: 'Activity',
          detail: 'WHOOP session',
          meta: '88 min',
          startTime: '16:05',
          caloriesKcal: 650,
        },
      ],
      []
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('merged-cardio-0-w-1-s-1');
  });

  it('keeps ride and row on the same day when durations differ', async () => {
    const { dedupeTrainingWeeklyActivities } = await import('../services/training-strength-dashboard');
    const stravaSessions = [
      { sport: 'ride', date: '2026-06-23', durationMin: 7, distanceKm: null, stravaId: 1, startTimeLocal: '19:46' },
      { sport: 'rowing', date: '2026-06-23', durationMin: 19, distanceKm: null, stravaId: 2, startTimeLocal: '19:53' },
    ];
    const result = dedupeTrainingWeeklyActivities(
      [
        {
          id: 'merged-1-0',
          kind: 'cardio',
          sources: ['whoop', 'strava'],
          title: 'Evening Ride',
          detail: '',
          meta: '19:46 · 7 min',
          startTime: '19:46',
          caloriesKcal: null,
        },
        {
          id: 'strava-2',
          kind: 'cardio',
          sources: ['strava'],
          title: 'Evening Row',
          detail: '',
          meta: '19:53 · 19 min',
          startTime: '19:53',
          caloriesKcal: null,
        },
      ],
      stravaSessions
    );
    expect(result.filter((a) => a.kind === 'cardio')).toHaveLength(2);
  });

  it('keeps multiple rides on the same day at different times', async () => {
    const { dedupeTrainingWeeklyActivities } = await import('../services/training-strength-dashboard');
    const stravaSessions = [
      { sport: 'ride', date: '2026-06-24', durationMin: 11, distanceKm: null, stravaId: 10, startTimeLocal: '09:42' },
      { sport: 'ride', date: '2026-06-24', durationMin: 13, distanceKm: null, stravaId: 11, startTimeLocal: '14:20' },
      { sport: 'ride', date: '2026-06-24', durationMin: 12, distanceKm: null, stravaId: 12, startTimeLocal: '20:04' },
    ];
    const result = dedupeTrainingWeeklyActivities(
      [
        { id: 'merged-11-3', kind: 'cardio', sources: ['whoop', 'strava'], title: 'Afternoon Ride', detail: '', meta: '14:20 · 13 min', startTime: '14:20', caloriesKcal: null },
        { id: 'merged-12-6', kind: 'cardio', sources: ['whoop', 'strava'], title: 'Evening Ride', detail: '', meta: '20:04 · 12 min', startTime: '20:04', caloriesKcal: null },
        { id: 'merged-10-2', kind: 'cardio', sources: ['whoop', 'strava'], title: 'Morning Ride', detail: '', meta: '09:42 · 11 min', startTime: '09:42', caloriesKcal: null },
      ],
      stravaSessions
    );
    expect(result.filter((a) => a.kind === 'cardio')).toHaveLength(3);
  });

  it('merges whoop bodybuilding with overlapping strava strength instead of dropping whoop', async () => {
    const { dedupeTrainingWeeklyActivities } = await import('../services/training-strength-dashboard');
    const stravaSessions = [
      {
        sport: 'workout',
        date: '2026-06-24',
        durationMin: 88,
        distanceKm: null,
        stravaId: 19049888640,
        startTimeLocal: '18:29',
      },
    ];
    const result = dedupeTrainingWeeklyActivities(
      [
        {
          id: 'strava-19049888640',
          kind: 'strength',
          sources: ['strava'],
          title: 'Evening Workout',
          detail: 'strava',
          meta: '18:29 · 88 min',
          startTime: '18:29',
          caloriesKcal: null,
        },
        {
          id: 'whoop-4',
          kind: 'strength',
          sources: ['whoop'],
          title: 'bodybuilding',
          detail: 'whoop',
          meta: '18:29 · 88 min',
          startTime: '18:29',
          caloriesKcal: 272,
        },
      ],
      stravaSessions
    );
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('bodybuilding');
    expect(result[0].sources).toEqual(['whoop', 'strava']);
  });

  it('keeps one row when strava id is shared', async () => {
    const { dedupeTrainingWeeklyActivities } = await import('../services/training-strength-dashboard');
    const stravaSessions = [
      {
        sport: 'ride',
        date: '2026-06-23',
        durationMin: 60,
        distanceKm: 28,
        stravaId: 991,
        startTimeLocal: '06:30',
      },
    ];
    const result = dedupeTrainingWeeklyActivities(
      [
        {
          id: 'merged-991-0',
          kind: 'cardio',
          sources: ['whoop', 'strava'],
          title: 'Morning Ride',
          detail: 'merged',
          meta: '60 min',
          startTime: '06:30',
          caloriesKcal: 400,
        },
        {
          id: 'strava-991',
          kind: 'cardio',
          sources: ['strava'],
          title: 'Morning Ride',
          detail: 'strava only',
          meta: '60 min',
          startTime: '06:30',
          caloriesKcal: 400,
        },
      ],
      stravaSessions
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('merged-991-0');
  });
});

describe('training weekly strength dedupe', () => {
  it('drops all wearable strength when logged lift exists same day', async () => {
    const { dedupeStrengthActivitiesForDay } = await import('../services/training-strength-dashboard');
    const result = dedupeStrengthActivitiesForDay(
      [
        {
          id: 'strava-19074015809',
          kind: 'strength',
          sources: ['strava'],
          title: 'Evening Workout',
          detail: '',
          meta: '44 min',
          startTime: '18:37',
          caloriesKcal: null,
        },
        {
          id: 'merged-99-0',
          kind: 'cardio',
          sources: ['whoop', 'strava'],
          title: 'Afternoon Ride',
          detail: '',
          meta: '12 min',
          startTime: '14:00',
          caloriesKcal: 71,
        },
      ],
      { hasLoggedStrength: true }
    );
    expect(result.map((a) => a.id)).toEqual(['merged-99-0']);
  });

  it('drops orphan whoop-only when logged lift exists same day (production filter path)', async () => {
    const { dedupeStrengthActivitiesForDay } = await import('../services/training-strength-dashboard');
    const result = dedupeStrengthActivitiesForDay(
      [
        {
          id: 'whoop-0',
          kind: 'strength',
          sources: ['whoop'],
          title: 'Bodybuilding',
          detail: '',
          meta: '44 min',
          startTime: '18:37',
          caloriesKcal: 58,
        },
      ],
      { hasLoggedStrength: true }
    );
    expect(result).toHaveLength(0);
  });

  it('drops orphan whoop-only when logged lift exists same day', async () => {
    const { dedupeStrengthActivitiesForDay } = await import('../services/training-strength-dashboard');
    const result = dedupeStrengthActivitiesForDay([
      {
        id: 'logged-0',
        kind: 'strength',
        sources: ['logged'],
        title: 'Upper',
        detail: '',
        meta: '5000 kg',
        startTime: null,
        caloriesKcal: null,
      },
      {
        id: 'whoop-0',
        kind: 'strength',
        sources: ['whoop'],
        title: 'Weightlifting',
        detail: '',
        meta: '45 min',
        startTime: '07:30',
        caloriesKcal: 200,
      },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('logged-0');
  });

  it('drops merged whoop+strava gym row when logged lift exists same day', async () => {
    const { dedupeStrengthActivitiesForDay } = await import('../services/training-strength-dashboard');
    const result = dedupeStrengthActivitiesForDay(
      [
        {
          id: 'merged-strength-strava-1-whoop-2',
          kind: 'strength',
          sources: ['whoop', 'strava'],
          title: 'bodybuilding',
          detail: '',
          meta: '18:37 · 44 min',
          startTime: '18:37',
          caloriesKcal: 58,
        },
        {
          id: 'merged-99-0',
          kind: 'cardio',
          sources: ['whoop', 'strava'],
          title: 'Afternoon Ride',
          detail: '',
          meta: '12 min',
          startTime: '14:00',
          caloriesKcal: 71,
        },
      ],
      { hasLoggedStrength: true }
    );
    expect(result.map((a) => a.id)).toEqual(['merged-99-0']);
  });

  it('drops merged whoop+strava gym row when logged lift in same activity list', async () => {
    const { dedupeStrengthActivitiesForDay } = await import('../services/training-strength-dashboard');
    const result = dedupeStrengthActivitiesForDay([
      {
        id: 'logged-0',
        kind: 'strength',
        sources: ['logged'],
        title: 'lift',
        detail: '',
        meta: '0 kg',
        startTime: '12:18',
        caloriesKcal: null,
      },
      {
        id: 'merged-strength-strava-1-whoop-2',
        kind: 'strength',
        sources: ['whoop', 'strava'],
        title: 'bodybuilding',
        detail: '',
        meta: '18:37 · 44 min',
        startTime: '18:37',
        caloriesKcal: 58,
      },
      {
        id: 'merged-99-0',
        kind: 'cardio',
        sources: ['whoop', 'strava'],
        title: 'Afternoon Ride',
        detail: '',
        meta: '12 min',
        startTime: '14:00',
        caloriesKcal: 71,
      },
    ]);
    expect(result.map((a) => a.id)).toEqual(['logged-0', 'merged-99-0']);
  });

  it('collapses multiple same-day WHOOP strength activities to longest per sport family', async () => {
    const { collapseWhoopStrengthSessionsForDay } = await import('../services/training-strength-dashboard');
    const collapsed = collapseWhoopStrengthSessionsForDay([
      whoopWorkout({ type: 'bodybuilding', durationMin: 88, startTimeLocal: '07:00', strain: 12, avgHr: 120, maxHr: 150, calories: 400 }),
      whoopWorkout({ type: 'bodybuilding', durationMin: 59, startTimeLocal: '08:30', strain: 8, avgHr: 110, maxHr: 140, calories: 250 }),
      whoopWorkout({ type: 'bodybuilding', durationMin: 44, startTimeLocal: '09:15', strain: 6, avgHr: 105, maxHr: 130, calories: 180 }),
    ]);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].durationMin).toBe(88);
  });

  it('collectWhoopPool includes adjacent days without duplicates', async () => {
    const { collectWhoopPool, whoopWorkoutKey } = await import('../services/training-strength-dashboard');
    const whoopByDate = new Map([
      [
        '2026-06-23',
        {
          strain: 12,
          recovery: 55,
          workouts: [whoopWorkout({ type: 'weightlifting', durationMin: 50, startTimeLocal: '07:00', strain: 10, avgHr: 120, maxHr: 150, calories: 300 })],
        },
      ],
      [
        '2026-06-24',
        {
          strain: 8,
          recovery: 60,
          workouts: [whoopWorkout({ type: 'weightlifting', durationMin: 40, startTimeLocal: '18:00', strain: 9, avgHr: 115, maxHr: 145, calories: 250 })],
        },
      ],
    ]);
    const pool = collectWhoopPool(whoopByDate, '2026-06-23');
    expect(pool).toHaveLength(2);
    expect(whoopWorkoutKey(pool[0])).toContain('weightlifting');
  });

  it('rebuildWhoopByActivityDate dedupes by whoopId and buckets by start time in athlete TZ', async () => {
    const { rebuildWhoopByActivityDate } = await import('../services/training-dashboard');
    const shared = {
      type: 'bodybuilding',
      whoopId: 'e099c763-8561-4495-857c-f99a7a8a1360',
      durationMin: 88,
      strain: 12.36,
      startTimeLocal: '2026-06-24T12:59:02.679Z',
    };
    const whoopRows = [
      {
        metric_date: '2026-06-22',
        strain_score: 13,
        recovery_score: 55,
        workouts_imported_json: [shared],
      },
      {
        metric_date: '2026-06-23',
        strain_score: 12,
        recovery_score: 56,
        workouts_imported_json: [shared],
      },
      {
        metric_date: '2026-06-23',
        strain_score: 12,
        recovery_score: 56,
        workouts_imported_json: [
          {
            type: 'bodybuilding',
            whoopId: '93e6a41d-c4fc-4988-bba6-c14363fc8679',
            durationMin: 59,
            strain: 10.96,
            startTimeLocal: '2026-06-23T13:12:58.446Z',
          },
        ],
      },
      {
        metric_date: '2026-06-25',
        strain_score: 11,
        recovery_score: 57,
        workouts_imported_json: [
          {
            type: 'bodybuilding',
            whoopId: 'c28fdd5e-e58c-4e56-b40f-bd9951322a9e',
            durationMin: 44,
            strain: 9.27,
            startTimeLocal: '2026-06-26T13:07:34.251Z',
          },
        ],
      },
    ];

    const byDate = rebuildWhoopByActivityDate(whoopRows, 'Asia/Kolkata');
    expect(byDate.get('2026-06-23')?.workouts.map((w) => w.durationMin)).toEqual([59]);
    expect(byDate.get('2026-06-24')?.workouts.map((w) => w.durationMin)).toEqual([88]);
    expect(byDate.get('2026-06-26')?.workouts.map((w) => w.durationMin)).toEqual([44]);
    expect(byDate.get('2026-06-22')?.workouts ?? []).toHaveLength(0);
    expect(byDate.get('2026-06-25')?.workouts ?? []).toHaveLength(0);
  });

  it('filterWeekDuplicateWhoopActivities keeps whoop row on first day only', async () => {
    const { filterWeekDuplicateWhoopActivities } = await import('../services/training-strength-dashboard');
    const whoop = [{ type: 'bodybuilding', durationMin: 88, startTimeLocal: '18:29', strain: 12, avgHr: 120, maxHr: 150, calories: 400 }];
    const activity = {
      id: 'whoop-0',
      kind: 'strength' as const,
      sources: ['whoop'] as Array<'logged' | 'whoop' | 'strava'>,
      title: 'Bodybuilding',
      detail: 'WHOOP',
      meta: '88 min',
      startTime: '18:29',
      caloriesKcal: null,
    };
    const consumed = new Set<string>();
    expect(filterWeekDuplicateWhoopActivities([activity], whoop as never, consumed)).toHaveLength(1);
    expect(filterWeekDuplicateWhoopActivities([activity], whoop as never, consumed)).toHaveLength(0);
  });
});

describe('training weekly activity filter', () => {
  it('excludes strength sessions and generic workout titles from Activity', async () => {
    const { isExcludedFromTrainingWeeklyActivity } = await import('../services/training-dashboard');

    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'strength', title: 'Upper', sources: ['logged'] })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'strength', title: 'Bodybuilding', sources: ['whoop'] })).toBe(false);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Workout' })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'weightlifting' })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Lower' })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Run' })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Walk' })).toBe(true);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Pickleball' })).toBe(false);
    expect(isExcludedFromTrainingWeeklyActivity({ kind: 'cardio', title: 'Cycling' })).toBe(false);
  });
});

describe('exercise display names', () => {
  it('title-cases catalog and raw exercise names', async () => {
    const { formatExerciseDisplayName } = await import('../services/exercise-display');

    expect(formatExerciseDisplayName('leg_press', 'leg_press')).toBe('Leg Press');
    expect(formatExerciseDisplayName('romanian deadlift', null)).toBe('Romanian Deadlift');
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

    const whoop = whoopWorkout({
      type: 'weightlifting',
      durationMin: 50,
      strain: 12.1,
      avgHr: 118,
      maxHr: 150,
      calories: 280,
      startTimeLocal: '17:30',
    });

    expect(loggedWorkoutOverlapsWhoop({ workout_type: 'lift', duration_min: 48 }, whoop)).toBe(true);
    expect(findWhoopIndexForLoggedStrength({ workout_type: 'lift' }, [whoop], new Set())).toBe(0);

    const detail = formatMergedStrengthDetail(
      { workout_type: 'legs', raw_input_text: 'Squat 5x5 RPE 8, legs cooked' },
      whoop
    );
    expect(detail).toContain('Squat 5x5');
    expect(detail).toContain('strain 12.1');
  });

  it('reuses persisted whoop_link when rebuilding weekly activities', async () => {
    const { findWhoopIndexByLink, whoopWorkoutMatchesLink } = await import(
      '../services/activity-wearable-sync'
    );
    const { buildTodayActivities } = await import('../services/today-activities');

    const whoop = whoopWorkout({
      type: 'weightlifting',
      durationMin: 50,
      strain: 12.1,
      avgHr: 118,
      maxHr: 150,
      calories: 280,
      startTimeLocal: '17:30',
    });
    const link = {
      type: 'weightlifting',
      durationMin: 50,
      strain: 12.1,
      avgHr: 118,
      maxHr: 150,
      calories: 280,
      startTimeLocal: '17:30',
    };

    expect(whoopWorkoutMatchesLink(whoop, link)).toBe(true);
    expect(findWhoopIndexByLink(link, [whoop], new Set())).toBe(0);

    const activities = buildTodayActivities({
      loggedWorkouts: [
        {
          workout_type: 'lift',
          total_volume_kg: 4200,
          fatigue_score: 7,
          muscle_groups_json: { legs: 12 },
          tags: [],
          raw_input_text: 'Squat 5x5',
          whoop_link_json: link,
        },
      ],
      whoopWorkouts: [whoop],
      stravaSessions: [],
    });

    expect(activities).toHaveLength(1);
    expect(activities[0].sources).toEqual(['logged', 'whoop']);
    expect(activities[0].id).toMatch(/^merged-lift-/);
  });

  it('matches strength logs to strava weight training sessions', async () => {
    const {
      findStravaIndexForLoggedStrength,
      isStrengthStravaSport,
      loggedStrengthOverlapsStrava,
    } = await import('../services/activity-wearable-sync');

    const stravaSession = {
      sport: 'WeightTraining',
      date: '2026-06-23',
      durationMin: 55,
      startTimeLocal: '17:30',
    };

    expect(isStrengthStravaSport('WeightTraining')).toBe(true);
    expect(isStrengthStravaSport('run')).toBe(false);
    expect(
      loggedStrengthOverlapsStrava(
        { workout_type: 'lift', duration_min: 52, started_at: '2026-06-23T17:28:00' },
        stravaSession
      )
    ).toBe(true);
    expect(
      findStravaIndexForLoggedStrength(
        { workout_type: 'lift', duration_min: 52, started_at: '2026-06-23T17:28:00' },
        [stravaSession],
        new Set()
      )
    ).toBe(0);
  });

  it('matches cardio logs to whoop running sessions', async () => {
    const { findWhoopIndexForLoggedCardio, inferLoggedSport } = await import('../services/activity-wearable-sync');
    const whoop = whoopWorkout({
      type: 'running',
      durationMin: 40,
      strain: 10.5,
      avgHr: 145,
      maxHr: 160,
      calories: 380,
      startTimeLocal: '06:30',
    });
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
    ).toContain('Logged to your diary');
    expect(formatWorkoutLogMessage({ fatigueScore: 7, totalVolumeKg: 4200 })).toContain('Logged workout.');
    expect(
      formatWorkoutLogMessage(
        { fatigueScore: 7, totalVolumeKg: 4200, workoutType: 'cardio' },
        whoopWorkout({ type: 'running', durationMin: 45, strain: 13.2, avgHr: 122, maxHr: 155, calories: 300, startTimeLocal: '18:00' }),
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
        summary: 'Toor dal thick',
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
        fiber: null,
        items: [{ id: 'i1', displayName: 'Toor dal thick', quantityG: 200, prepState: 'cooked', calories: 200, protein: 10, fat: 5, carbs: 30, confidence: 0.9, caloriesMin: null, caloriesMax: null }],
      },
    ]);
    expect(fiber).toBeGreaterThan(5);
  });

  it('estimates fiber from history item rows', async () => {
    const { estimateFiberGFromItemRows } = await import('../services/nutrition-macro-status');
    const fiber = estimateFiberGFromItemRows(
      [{ displayName: 'Palak sabzi', carbs: 12 }],
      [{ carbs: 40 }]
    );
    expect(fiber).toBeGreaterThan(4);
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

  it('applies open cycle strain to cycle day without copying calories to next WHOOP day', async () => {
    const { applyOpenCycleStrainToToday, shouldImportWhoopCycleStrain, whoopCycleMetricDate } =
      await import('../services/whoop');
    const dayMap = new Map();
    const open = {
      id: 1,
      start: '2026-06-23T06:00:00.000Z',
      score_state: 'SCORED',
      timezone_offset: '-05:00',
      score: { strain: 9.5, kilojoule: 3000 },
    };
    expect(shouldImportWhoopCycleStrain(open)).toBe(true);
    applyOpenCycleStrainToToday(dayMap as never, [open]);

    const cycleDate = whoopCycleMetricDate(open);
    expect(dayMap.get(cycleDate)?.strainScore).toBe(9.5);
    expect(dayMap.get(cycleDate)?.activeCalories).toBe(Math.round(3000 / 4.184));

    for (const [date, entry] of dayMap.entries()) {
      if (date !== cycleDate) {
        expect(entry.activeCalories).toBeUndefined();
      }
    }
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
        caloriesKcal: null,
      },
    ],
    todayWorkouts: [],
    topSoreness: [['quads', 5]],
    activeInjuries: [{ body_area: 'achilles', status: 'monitor' }],
    facts: {
      date: '2026-06-23',
      dayType: 'upper',
      trainingPosture: 'cap',
      readiness: 'cap',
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
        hrZones: { today: null, week: null },
        weeklyCardioMinutes: 95,
        weeklyRunKm: 12,
        weeklyRideKm: 0,
        legStrainPercentile: 55,
        activeCalories: 420,
      },
      weight: { latestKg: 80, trendKgPerWeek: -0.2 },
      wearable: { whoopConnected: true, stravaConnected: true, lastSyncAt: null },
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
      signals: 'readiness: cap · schedule: upper · hard_days_7d: 2',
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
      verdict: 'cap',
      insights: [{ type: 'warn', text: 'quads soreness 7/10' }],
      cardioGoalMinutes: 150,
    });
    expect(text).toContain('Verdict: cap');
    expect(text).toContain('running');
    expect(text).toContain('quads soreness');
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
          workoutType: 'lift',
          tags: [],
          totalVolumeKg: 5400,
          fatigueScore: 6,
          muscleGroups: {},
          rpeSessionAvg: null,
          needsClarification: [],
          durationMin: null,
          rawSummary: null,
        },
        {
          exercises: [],
          workoutType: 'lift',
          tags: [],
          totalVolumeKg: 5000,
          fatigueScore: 5,
          muscleGroups: {},
          rpeSessionAvg: null,
          needsClarification: [],
          durationMin: null,
          rawSummary: null,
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
      durationMin: null,
      rawSummary: null,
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

describe('injury update payload', () => {
  it('parses resolved shoulder injury', () => {
    const parsed = parseInjuryUpdateStructured({
      body_area: 'shoulder',
      status: 'resolved',
      description: 'My shoulder pain is resolved now',
    });
    expect(parsed?.body_area).toBe('shoulder');
    expect(parsed?.status).toBe('resolved');
  });

  it('parses active achilles flare', () => {
    const parsed = parseInjuryUpdateStructured({
      body_area: 'achilles',
      status: 'active',
      description: 'Achilles is flared up badly today',
    });
    expect(parsed?.body_area).toBe('achilles');
    expect(parsed?.status).toBe('active');
  });

  it('returns null when payload invalid', () => {
    expect(parseInjuryUpdateStructured({ body_area: '', status: 'active', description: 'pain' })).toBeNull();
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

describe('nutrition over-budget insight', () => {
  it('ranks fat drivers from meal items', async () => {
    const { buildDeterministicNutritionInsight } = await import('../services/nutrition-insights-llm');
    const { buildMacroProgress } = await import('../services/nutrition-macro-status');

    const macros = buildMacroProgress({
      caloriesEaten: 2143,
      caloriesTarget: 2295,
      proteinEaten: 163,
      proteinTarget: 150,
      fatEaten: 107,
      carbsEaten: 172,
      fiberEaten: 20,
      fatTarget: 64,
      carbsTarget: 280,
      fiberTarget: 32,
      isToday: true,
      hour: 15,
    });

    const insight = buildDeterministicNutritionInsight({
      macros,
      meals: [
        {
          id: 'm1',
          mealType: 'lunch',
          loggedAt: new Date().toISOString(),
          summary: 'Chicken biryani with raita',
          rawInputText: null,
          source: 'chat',
          confidence: 0.82,
          assumptions: [],
          calories: 2143,
          caloriesMin: 0,
          caloriesMax: 0,
          protein: 163,
          proteinMin: 0,
          proteinMax: 0,
          fat: 107,
          carbs: 172,
          fiber: 20,
          items: [
            {
              id: 'i1',
              displayName: 'chicken biryani',
              quantityG: 400,
              prepState: 'cooked',
              calories: 1600,
              protein: 90,
              fat: 72,
              carbs: 140,
              confidence: 0.8,
              caloriesMin: null,
              caloriesMax: null,
            },
            {
              id: 'i2',
              displayName: 'raita',
              quantityG: 150,
              prepState: 'cooked',
              calories: 543,
              protein: 73,
              fat: 35,
              carbs: 32,
              confidence: 0.85,
              caloriesMin: null,
              caloriesMax: null,
            },
          ],
        },
      ],
    });

    expect(insight).not.toBeNull();
    expect(insight!.summary).toContain('43');
    expect(
      insight!.drivers.some((d) => {
        const item = d.item.toLowerCase();
        return item.includes('biryani') || item.includes('raita');
      })
    ).toBe(true);
  });
});

describe('today hero summary', () => {
  it('builds narrative hero: changed, win, next — not stat dumps', async () => {
    const { buildDeterministicHeroSummary, buildHeroInsightSignals } = await import('../services/today-insights-llm');
    const dashboard = {
      date: '2026-06-23',
      headline: 'WHOOP 76%',
      verdict: 'cap' as const,
      dayType: 'upper',
      recoveryBand: 'moderate',
      calorieAdjustmentReason: null,
      nutrition: {
        caloriesEaten: 2143,
        caloriesTarget: 2295,
        caloriesRemaining: 152,
        proteinEaten: 163,
        proteinTarget: 150,
        proteinRemaining: 0,
        fatEaten: 107,
        carbsEaten: 172,
        meals: [
          {
            mealType: 'lunch',
            summary: 'Chicken biryani with raita',
            calories: 2143,
            protein: 163,
            fat: 107,
            carbs: 172,
          },
        ],
      },
      readiness: { whoopRecoveryPct: 76, whoopSleepScore: 78, sleepHours: 7.2, hrvMs: 68, hrvVsBaselinePct: -5, restingHr: 54 },
      load: {
        strainToday: 8.4,
        strain7dAvg: 11,
        weeklyHardDays: 2,
        weeklyCardioMinutes: 95,
        weeklyCardioGoalMinutes: 180,
        weeklyRunKm: 12,
        weeklyRideKm: 0,
        activeCalories: 420,
      },
      training: {
        todayWorkouts: [],
        yesterdayType: 'cardio',
        yesterdayActivities: [{ title: 'Morning run 8km', kind: 'cardio' }],
      },
      recommendations: {
        workout: 'Cap intensity — upper accessories or walk.',
        cardio: 'Easy 20–30 min if legs feel fresh.',
        recovery: 'Sleep was OK; HRV slightly below baseline.',
      },
      insights: [],
      activeInjuries: [],
      topSoreness: [],
      wearable: { whoopConnected: true },
    };
    const signals = buildHeroInsightSignals(
      {
        date: '2026-06-23',
        facts: {
          recovery: { whoopRecoveryPct: 76, hrvVsBaselinePct: -5 },
        },
        activeInjuries: [],
      } as unknown as Parameters<typeof buildHeroInsightSignals>[0],
      dashboard,
      [
        { date: '2026-06-22', recovery: 82, strain: 14 },
        { date: '2026-06-23', recovery: 76, strain: 8 },
      ]
    );
    const text = buildDeterministicHeroSummary(dashboard, signals);
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    expect(sentences.length).toBeGreaterThanOrEqual(3);
    expect(sentences.length).toBeLessThanOrEqual(5);
    const lower = text.toLowerCase();
    expect(
      ['yesterday', 'biryani', 'stacking', 'shapes up', '2143/2295', 'kcal'].some((k) => lower.includes(k))
    ).toBe(true);
    expect(lower.includes('protein')).toBe(true);
    expect(['dinner', 'walk', 'rest', 'lean'].some((k) => lower.includes(k))).toBe(true);
    expect(lower.includes('/ kcal') || lower.includes('/kcal')).toBe(false);
  });

  it('uses macro-total framing when the day is a single macro estimate', async () => {
    const { buildDeterministicHeroSummary, buildHeroInsightSignals } = await import('../services/today-insights-llm');
    const dashboard = {
      date: '2026-06-23',
      headline: 'WHOOP 80%',
      verdict: 'push' as const,
      dayType: 'upper',
      recoveryBand: 'high',
      calorieAdjustmentReason: null,
      nutrition: {
        caloriesEaten: 1800,
        caloriesTarget: 2200,
        caloriesRemaining: 400,
        proteinEaten: 120,
        proteinTarget: 160,
        proteinRemaining: 40,
        fatEaten: 85,
        carbsEaten: 150,
        meals: [
          {
            mealType: 'dinner',
            summary: 'Day total (macro estimate)',
            calories: 1800,
            protein: 120,
            fat: 85,
            carbs: 150,
          },
        ],
      },
      readiness: { whoopRecoveryPct: 80, whoopSleepScore: 82, sleepHours: 7.5, hrvMs: 70, hrvVsBaselinePct: 2, restingHr: 52 },
      load: {
        strainToday: 6,
        strain7dAvg: 9,
        weeklyHardDays: 1,
        weeklyCardioMinutes: 60,
        weeklyCardioGoalMinutes: 180,
        weeklyRunKm: 8,
        weeklyRideKm: 0,
        activeCalories: 300,
      },
      training: { todayWorkouts: [], yesterdayType: null, yesterdayActivities: [] },
      recommendations: {
        workout: 'Upper session is on.',
        cardio: 'Easy cardio optional.',
        recovery: 'Recovery looks good.',
      },
      insights: [],
      activeInjuries: [],
      topSoreness: [],
      wearable: { whoopConnected: true },
    };
    const signals = buildHeroInsightSignals(
      {
        date: '2026-06-23',
        facts: { recovery: { whoopRecoveryPct: 80, hrvVsBaselinePct: 2 } },
        activeInjuries: [],
      } as unknown as Parameters<typeof buildHeroInsightSignals>[0],
      dashboard
    );
    const text = buildDeterministicHeroSummary(dashboard, signals).toLowerCase();
    expect(text).not.toContain('one dinner');
    expect(text).not.toContain('macro estimate)');
    expect(text).toContain('macro total');
    expect(text).toContain('kcal');
    expect(text).not.toContain('keep dinner lean');
    expect(text).not.toContain('—');
  });

  it('buildMacroInsightSentenceCompact is glanceable for Today hero', async () => {
    const { buildMacroInsightSentenceCompact } = await import('../services/today-insights-llm');
    const text = buildMacroInsightSentenceCompact({
      date: '2026-06-23',
      headline: 'WHOOP 80%',
      verdict: 'push',
      dayType: 'upper',
      recoveryBand: 'high',
      calorieAdjustmentReason: null,
      nutrition: {
        caloriesEaten: 1800,
        caloriesTarget: 2200,
        caloriesRemaining: 400,
        proteinEaten: 120,
        proteinTarget: 160,
        proteinRemaining: 40,
        fatEaten: 85,
        carbsEaten: 150,
        meals: [
          {
            mealType: 'dinner',
            summary: 'Day total (macro estimate)',
            calories: 1800,
            protein: 120,
            fat: 85,
            carbs: 150,
          },
        ],
      },
      readiness: { whoopRecoveryPct: 80, whoopSleepScore: 82, sleepHours: 7.5, hrvMs: 70, hrvVsBaselinePct: 2, restingHr: 52 },
      load: {
        strainToday: 6,
        strain7dAvg: 9,
        weeklyHardDays: 1,
        weeklyCardioMinutes: 60,
        weeklyCardioGoalMinutes: 180,
        weeklyRunKm: 8,
        weeklyRideKm: 0,
        activeCalories: 300,
      },
      training: { todayWorkouts: [], yesterdayType: null, yesterdayActivities: [] },
      recommendations: { workout: 'Upper session is on.', cardio: 'Easy cardio optional.', recovery: 'Recovery looks good.' },
      insights: [],
      activeInjuries: [],
      topSoreness: [],
      wearable: { whoopConnected: true },
    }).toLowerCase();
    expect(text).toContain('1800/2200');
    expect(text).toContain('fat over');
    expect(text).toContain('day macro total');
    expect(text.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(2);
    expect(text).not.toContain('—');
  });

  it('buildMacroInsightSentence stays detailed for full macro reads', async () => {
    const { buildMacroInsightSentence } = await import('../services/today-insights-llm');
    const text = buildMacroInsightSentence({
      date: '2026-06-23',
      headline: 'WHOOP 80%',
      verdict: 'push',
      dayType: 'upper',
      recoveryBand: 'high',
      calorieAdjustmentReason: null,
      nutrition: {
        caloriesEaten: 1800,
        caloriesTarget: 2200,
        caloriesRemaining: 400,
        proteinEaten: 120,
        proteinTarget: 160,
        proteinRemaining: 40,
        fatEaten: 85,
        carbsEaten: 150,
        meals: [
          {
            mealType: 'dinner',
            summary: 'Day total (macro estimate)',
            calories: 1800,
            protein: 120,
            fat: 85,
            carbs: 150,
          },
        ],
      },
      readiness: { whoopRecoveryPct: 80, whoopSleepScore: 82, sleepHours: 7.5, hrvMs: 70, hrvVsBaselinePct: 2, restingHr: 52 },
      load: {
        strainToday: 6,
        strain7dAvg: 9,
        weeklyHardDays: 1,
        weeklyCardioMinutes: 60,
        weeklyCardioGoalMinutes: 180,
        weeklyRunKm: 8,
        weeklyRideKm: 0,
        activeCalories: 300,
      },
      training: { todayWorkouts: [], yesterdayType: null, yesterdayActivities: [] },
      recommendations: { workout: 'Upper session is on.', cardio: 'Easy cardio optional.', recovery: 'Recovery looks good.' },
      insights: [],
      activeInjuries: [],
      topSoreness: [],
      wearable: { whoopConnected: true },
    }).toLowerCase();
    expect(text).toContain('1800');
    expect(text).toContain('friction');
    expect(text).toContain('protein');
    expect(text.split(/(?<=[.!?])\s+/).length).toBeGreaterThanOrEqual(3);
    expect(text).not.toContain('—');
  });
});

describe('manual activity burn', () => {
  it('parses add-burn requests from natural language', async () => {
    const { tryParseManualBurnFromMessage } = await import('@ai-fitness-os/shared');
    const parsed = tryParseManualBurnFromMessage(
      'i did strength training also while not wearing whoop but i think i must have burned atleast 100 calories can you add it?'
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.calories_kcal).toBe(100);
    expect(parsed!.activity_label).toBe('Strength training');
  });

  it('does not confuse food macro totals with burn', async () => {
    const { tryParseManualBurnFromMessage } = await import('@ai-fitness-os/shared');
    expect(
      tryParseManualBurnFromMessage('Macro Estimate till now Calories ~1180 kcal Protein ~68 g')
    ).toBeNull();
  });

  it('includes manual burn kcal on logged strength activities', () => {
    const activities = buildTodayActivities({
      loggedWorkouts: [
        {
          workout_type: 'lift',
          total_volume_kg: 0,
          fatigue_score: 4,
          muscle_groups_json: {},
          tags: ['manual_burn'],
          raw_input_text: 'Strength training',
          estimated_calories_kcal: 100,
        },
      ],
      stravaSessions: [],
      whoopWorkouts: [],
    });
    expect(activities[0]?.caloriesKcal).toBe(100);
  });
});

describe('post food log coach', () => {
  it('uses short diary chips instead of log dumps', async () => {
    const { foodDiaryActivityChip } = await import('../services/post-food-log-coach');
    expect(foodDiaryActivityChip('day_total')).toBe('Day total saved to diary');
    expect(foodDiaryActivityChip('meal')).toBe('Meal saved to diary');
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
    expect(result.detail.toLowerCase()).toContain('fat loss');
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

describe('resolveLatestWeightKg priority', () => {
  it('prefers today manual log, then morning weight, then prior manual', async () => {
    const { pickLatestWeightKg } = await import('../services/ledger');
    expect(pickLatestWeightKg(74.1, 74.5, 75.2)).toBe(74.1);
    expect(pickLatestWeightKg(null, 74.5, 75.2)).toBe(74.5);
    expect(pickLatestWeightKg(null, null, 75.2)).toBe(75.2);
    expect(pickLatestWeightKg(null, null, null)).toBeNull();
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
      burnKcalForCap: 2400,
      burnKcalActual: 2400,
    });
    expect(plan).not.toBeNull();
    expect(plan!.direction).toBe('lose');
    expect(plan!.requiredEnergyDeltaKcal).toBeGreaterThanOrEqual(200);
    expect(plan!.burnTargetKcal).toBe(plan!.requiredEnergyDeltaKcal + 2100);
    expect(plan!.maxEatKcal).toBe(2100);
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
      burnKcalForCap: 2400,
      burnKcalActual: 2400,
    });
    expect(plan!.onTrack).toBe(false);
    expect(plan!.gapKcal).toBeGreaterThan(0);
  });

  it('flags low-burn day without lowering eat target', () => {
    const plan = computeGoalEnergyPlan({
      today: '2026-06-21',
      phase: 'cut',
      currentWeightKg: 75.1,
      targetWeightKg: 73,
      targetDate: '2026-09-01',
      caloriesTarget: 2295,
      caloriesEaten: 2143,
      burnKcalForCap: 1795,
      burnKcalActual: 1795,
    });
    expect(plan!.lowBurnDay).toBe(true);
    expect(plan!.maxEatKcal).toBe(2295);
    expect(plan!.burnShortfallKcal).toBeGreaterThan(0);
    expect(plan!.budgetOverKcal).toBeNull();
    expect(plan!.detail.toLowerCase()).toContain('below plan burn');
    expect(plan!.detail.toLowerCase()).toContain("don't cut food");
  });

  it('keeps deficit pace on goal timeline when burn or eaten change', () => {
    const base = {
      today: '2026-06-21',
      phase: 'cut',
      currentWeightKg: 75.2,
      targetWeightKg: 73.5,
      targetDate: '2026-07-12',
      caloriesTarget: 2200,
    };
    const lowBurn = computeGoalEnergyPlan({
      ...base,
      caloriesEaten: 1500,
      burnKcalForCap: 1600,
      burnKcalActual: 1600,
    });
    const highBurn = computeGoalEnergyPlan({
      ...base,
      caloriesEaten: 2500,
      burnKcalForCap: 2800,
      burnKcalActual: 2800,
    });
    expect(lowBurn!.requiredEnergyDeltaKcal).toBe(highBurn!.requiredEnergyDeltaKcal);
    expect(lowBurn!.actualEnergyDeltaKcal).toBe(100);
    expect(highBurn!.actualEnergyDeltaKcal).toBe(300);
  });

  it('uses projected burn for pace context but keeps eat target as cap', () => {
    const result = computeEnergyBalance({
      today: '2026-06-21',
      caloriesEaten: 2143,
      caloriesTarget: 2295,
      whoopBurnKcal: 1795,
      baselineBurnExtrapolatedKcal: 1993,
      baselineBurnProjectedKcal: 2392,
      activityBurnKcal: 285,
      whoopConnected: true,
      phase: 'cut',
      proteinEaten: 163,
      proteinTarget: 150,
      currentWeightKg: 75.1,
      targetWeightKg: 73,
      targetDate: '2026-09-01',
    });
    expect(result.usingProjectedBurn).toBe(true);
    expect(result.hasBurnProjection).toBe(true);
    expect(result.baselineBurnExtrapolatedKcal).toBe(1993);
    expect(result.baselineBurnProjectedKcal).toBe(2392);
    expect(result.activityBurnKcal).toBe(285);
    expect(result.caloriesBurnedProjected).toBe(2677);
    expect(result.maxEatPct).not.toBeNull();
    expect(result.goal?.maxEatKcal).toBe(2295);
    expect(result.goal?.burnSurplusKcal).toBeGreaterThan(0);
    expect(result.goal?.actualEnergyDeltaKcal).toBe(1795 - 2143);
  });

  it('keeps burn projection visible when projected burn is within 40 kcal of so far', () => {
    const result = computeEnergyBalance({
      today: '2026-06-21',
      caloriesEaten: 2143,
      caloriesTarget: 2295,
      whoopBurnKcal: 2650,
      baselineBurnExtrapolatedKcal: 1993,
      baselineBurnProjectedKcal: 2392,
      activityBurnKcal: 285,
      whoopConnected: true,
      phase: 'cut',
      proteinEaten: 163,
      proteinTarget: 150,
      currentWeightKg: 75.1,
      targetWeightKg: 73,
      targetDate: '2026-09-01',
    });
    expect(result.caloriesBurnedProjected).toBe(2677);
    expect(result.usingProjectedBurn).toBe(false);
    expect(result.hasBurnProjection).toBe(true);
    expect(result.burnedBaselineExtrapolatedPct).not.toBeNull();
    expect(result.burnedBaselineProjectedPct).not.toBeNull();
  });
});

describe('meal validation', () => {
  it('applies validator adjustments and lowers confidence when implausible', async () => {
    const { LOG_MEAL_PAYLOAD_EXAMPLE } = await import('@ai-fitness-os/shared');
    const { applyMealValidation } = await import('../services/food-llm-validate');
    const outcome = applyMealValidation(LOG_MEAL_PAYLOAD_EXAMPLE, {
      plausible: false,
      calories_kcal: 380,
      protein_g: 20,
      carbs_g: 35,
      fat_g: 16,
      confidence: 0.7,
      issues: ['Poha portion may be cooked weight, not raw'],
      adjusted: true,
    });
    expect(outcome.meal.calories_kcal).toBe(380);
    expect(outcome.adjusted).toBe(true);
    expect(outcome.meal.confidence).toBeLessThanOrEqual(0.72);
  });
});

describe('food-diary payload', () => {
  it('parses valid log_meal and rejects invalid', async () => {
    const { parseLogMealPayload, toNormalizedMealLog, macroEstimatesFromDayTotals, LOG_MEAL_PAYLOAD_EXAMPLE } =
      await import('@ai-fitness-os/shared');
    const parsed = parseLogMealPayload(LOG_MEAL_PAYLOAD_EXAMPLE);
    expect(parsed?.calories_kcal).toBe(420);
    expect(toNormalizedMealLog(parsed!).caloriesKcal).toBe(420);
    expect(parseLogMealPayload({ description: 'eggs', calories_kcal: 0, protein_g: 10 })).toBeNull();
    expect(macroEstimatesFromDayTotals({ calories_kcal: 2000, protein_g: 150, carbs_g: 200, fat_g: 70 }).calories).toEqual({
      best: 2000,
      min: 2000,
      max: 2000,
    });
    expect(macroEstimatesFromDayTotals({ calories_kcal: 1850, protein_g: 170, carbs_g: 115, fat_g: 81, fiber_g: 22 }).fiber).toEqual({
      best: 22,
      min: 22,
      max: 22,
    });
  });

  it('computeFiberEaten prefers stored fiber over estimates', async () => {
    const { computeFiberEaten } = await import('../services/nutrition-macro-status');
    const stored = computeFiberEaten([
      {
        fiber: 22,
        carbs: 115,
        items: [{ displayName: 'rice', carbs: 50 }],
      },
    ]);
    expect(stored).toBe(22);

    const estimated = computeFiberEaten([
      {
        fiber: null,
        carbs: 115,
        items: [{ displayName: 'dal', carbs: 40 }],
      },
    ]);
    expect(estimated).toBeGreaterThan(3);
  });
});

describe('meal-display', () => {
  it('formats meal summary from raw text', async () => {
    const { formatMealSummary, mealInputForStorage } = await import('../services/meal-display');
    expect(formatMealSummary('lunch: dal, 2 roti, curd', [])).toBe('lunch: dal, 2 roti, curd');
    expect(mealInputForStorage('lunch: dal, 2 roti', ['dal', 'roti'])).toBe('lunch: dal, 2 roti');
  });
});
