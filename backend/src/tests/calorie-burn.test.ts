import { describe, it, expect } from 'vitest';
import {
  actualDayProgressFraction,
  buildCalorieBurnSummary,
  dayProgressForLogDate,
  isStaleWhoopBurnForCalendarDay,
  pickActivityCalories,
} from '../services/calorie-burn';

describe('calorie burn', () => {
  describe('pickActivityCalories', () => {
    it('prefers WHOOP over Strava', () => {
      expect(pickActivityCalories(120, 95)).toBe(120);
    });

    it('falls back to Strava when WHOOP missing', () => {
      expect(pickActivityCalories(null, 88)).toBe(88);
    });

    it('returns null when neither source has calories', () => {
      expect(pickActivityCalories(0, null)).toBe(null);
    });
  });

  describe('day progress', () => {
    it('uses actual local elapsed fraction, not a midnight floor', () => {
      const now = new Date('2026-06-24T01:30:00+05:30');
      expect(actualDayProgressFraction(now, 'Asia/Kolkata')).toBeCloseTo(1.5 / 24, 3);
      expect(dayProgressForLogDate('2026-06-24', now, 'Asia/Kolkata')).toBeCloseTo(1.5 / 24, 3);
    });
  });

  describe('buildCalorieBurnSummary', () => {
    it('sums activity calories and computes baseline from WHOOP total', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 2450,
        whoopConnected: true,
        activities: [
          {
            id: 'w1',
            title: 'walking',
            sources: ['whoop'],
            caloriesKcal: 89,
            durationMin: 19,
            startTime: '8:10',
          },
          {
            id: 'w2',
            title: 'strength',
            sources: ['logged', 'whoop'],
            caloriesKcal: 210,
            durationMin: 52,
            startTime: '17:30',
          },
          {
            id: 'logged-1',
            title: 'upper',
            sources: ['logged'],
            caloriesKcal: null,
          },
        ],
      });

      expect(summary.whoopTotalKcal).toBe(2450);
      expect(summary.activitiesTotalKcal).toBe(299);
      expect(summary.baselineKcal).toBe(2151);
      expect(summary.activities).toHaveLength(2);
      expect(summary.activitiesWithoutCalories).toBe(1);
      expect(summary.note).toBeNull();
    });

    it('notes when activity sum exceeds WHOOP total', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 300,
        whoopConnected: true,
        activities: [
          {
            id: 'a',
            title: 'run',
            sources: ['strava'],
            caloriesKcal: 420,
          },
        ],
      });

      expect(summary.baselineKcal).toBe(0);
      expect(summary.note!.toLowerCase()).toContain('exceed whoop daily total');
    });

    it('handles missing WHOOP total while connected', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: null,
        whoopConnected: true,
        activities: [],
      });

      expect(summary.baselineKcal).toBeNull();
      expect(summary.projection).toBeNull();
      expect(summary.note!.toLowerCase()).toContain('syncs');
    });

    it('extrapolates baseline burn to 24h from day progress', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 1795,
        whoopConnected: true,
        logDate: '2026-06-21',
        now: new Date('2026-06-21T18:00:00+05:30'),
        timezone: 'Asia/Kolkata',
        activities: [
          { id: 'a1', title: 'walk', sources: ['whoop'], caloriesKcal: 300, durationMin: 30, startTime: '08:00' },
        ],
      });

      expect(summary.baselineKcal).toBe(1495);
      expect(summary.projection).not.toBeNull();
      expect(summary.projection!.baselineExtrapolatedKcal).toBe(
        Math.round(1495 / summary.projection!.dayProgress)
      );
      expect(summary.projection!.baselineProjectedKcal).toBeGreaterThan(
        summary.projection!.baselineExtrapolatedKcal
      );
      expect(summary.projection!.baselineProjectedKcal).toBe(
        Math.round(summary.projection!.baselineExtrapolatedKcal * 1.2)
      );
      expect(summary.projection!.neatTefMultiplier).toBe(1.2);
    });

    it('clamps baseline extrapolation when workout kcal is mixed into WHOOP total', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 1920,
        whoopConnected: true,
        logDate: '2026-06-21',
        now: new Date('2026-06-21T10:00:00+05:30'),
        timezone: 'Asia/Kolkata',
        activities: [],
      });

      expect(summary.projection).not.toBeNull();
      expect(summary.projection!.baselineExtrapolatedKcal).toBeLessThan(5000);
      expect(summary.projection!.baselineProjectedKcal).toBeLessThan(6000);
    });

    it('still returns a projection snapshot late in the day', () => {
      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 2500,
        whoopConnected: true,
        logDate: '2026-06-21',
        now: new Date('2026-06-21T23:30:00+05:30'),
        timezone: 'Asia/Kolkata',
        activities: [{ id: 'a1', title: 'walk', sources: ['whoop'], caloriesKcal: 300 }],
      });

      expect(summary.projection).not.toBeNull();
      expect(summary.projection!.baselineProjectedKcal).toBeGreaterThan(0);
    });

    it('skips projection when WHOOP burn is stale after calendar day change', () => {
      const now = new Date('2026-06-24T02:00:00+05:30');
      expect(
        isStaleWhoopBurnForCalendarDay({
          whoopSoFarKcal: 2200,
          logDateIso: '2026-06-24',
          now,
          timezone: 'Asia/Kolkata',
        })
      ).toBe(true);

      const summary = buildCalorieBurnSummary({
        whoopTotalKcal: 2200,
        whoopConnected: true,
        logDate: '2026-06-24',
        now,
        timezone: 'Asia/Kolkata',
        activities: [],
      });

      expect(summary.projection).toBeNull();
      expect(summary.note!.toLowerCase()).toContain('previous cycle');
    });
  });
});
