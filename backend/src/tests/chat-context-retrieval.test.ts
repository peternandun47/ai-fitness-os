import { describe, expect, it } from 'vitest';
import {
  formatNutritionHistoryForChat,
  formatRunningDashboardForChat,
  formatTrainingHistoryForChat,
  normalizeContextSlices,
} from '../services/chat-context-retrieval';
import type { RunningDashboard } from '../services/running-dashboard';

describe('normalizeContextSlices', () => {
  it('filters invalid and caps at 5', () => {
    expect(
      normalizeContextSlices([
        'running',
        'bogus',
        'nutrition_week',
        'lift_progression',
        'exercise_history',
        'training_history',
        'training_day',
      ])
    ).toEqual(['running', 'nutrition_week', 'lift_progression', 'exercise_history', 'training_history']);
  });

  it('accepts exercise_history slice', () => {
    expect(normalizeContextSlices(['exercise_history'])).toEqual(['exercise_history']);
  });

  it('accepts training_day slice', () => {
    expect(normalizeContextSlices(['training_day', 'exercise_history'])).toEqual([
      'training_day',
      'exercise_history',
    ]);
  });
});

describe('formatRunningDashboardForChat', () => {
  it('includes weekly stats and recent runs', () => {
    const text = formatRunningDashboardForChat({
      rangeDays: 90,
      endDate: '2026-06-24',
      thisWeek: { runs: 3, distanceKm: 15, movingMin: 90, elevationM: 0, avgPaceMinPerKm: 6, avgHr: 150, bestPace5k: null, longestRun: null },
      lastWeek: { runs: 2, distanceKm: 10, movingMin: 60, elevationM: 0, avgPaceMinPerKm: 6.2, avgHr: 148, bestPace5k: null, longestRun: null },
      weekOverWeek: { distanceKmDelta: 5, runsDelta: 1, movingMinDelta: 30, avgPaceDeltaSec: null, volumeChangePct: 50 },
      fourWeekAvgDistanceKm: 12,
      progressInsight: 'Volume up',
      prs: { bestPace: null, longestRun: null, longestDuration: null },
      runs: [{ date: '2026-06-24', distanceKm: 5, durationMin: 30, avgPaceMinPerKm: 6, sport: 'run', source: 'strava', id: '1', name: 'Easy', sources: ['strava'] }],
    } as unknown as RunningDashboard);
    expect(text).toContain('15.0 km');
    expect(text).toContain('Volume up');
    expect(text).toContain('2026-06-24');
  });
});

describe('formatNutritionHistoryForChat', () => {
  it('summarizes logged days', () => {
    const text = formatNutritionHistoryForChat(
      {
        startDate: '2026-06-18',
        endDate: '2026-06-24',
        days: [
          {
            date: '2026-06-24',
            mealCount: 3,
            caloriesEaten: 2100,
            proteinEaten: 160,
            fatEaten: 70,
            carbsEaten: 200,
            fiberEaten: 18,
            caloriesTarget: 2400,
            proteinTarget: 180,
            proteinHit: true,
            caloriesRemaining: 300,
          },
        ],
        summary: {
          daysInRange: 7,
          daysLogged: 5,
          avgCaloriesEaten: 2200,
          avgProteinEaten: 150,
          proteinHitRate: 80,
          totalCaloriesEaten: 11000,
          totalProteinEaten: 750,
        },
      },
      'last 7 days'
    );
    expect(text).toContain('80%');
    expect(text).toContain('2100/2400');
  });
});

import type { TrainingHistoryResponse } from '../services/training-dashboard';

describe('formatTrainingHistoryForChat', () => {
  it('lists active days', () => {
    const h: TrainingHistoryResponse = {
      from: '2026-06-10',
      to: '2026-06-24',
      days: [
        {
          date: '2026-06-24',
          activityCount: 2,
          totalVolumeKg: 5000,
          cardioMinutes: 0,
          cardioDistanceKm: 0,
          strain: 12,
          dayType: 'upper',
          strengthSessions: 1,
          recovery: 70,
          previewTitles: ['Squat'],
        },
      ],
      totals: { activityCount: 2, totalVolumeKg: 5000, cardioMinutes: 0, cardioDistanceKm: 0, avgStrain: 12 },
    };
    const text = formatTrainingHistoryForChat(h);
    expect(text).toContain('5000 kg');
  });
});
