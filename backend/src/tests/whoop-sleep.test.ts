import { describe, it, expect } from 'vitest';
import {
  formatSleepStages,
  hasUsableSleepStages,
  normalizeLocalTime,
} from '../services/whoop-detail';

describe('whoop detail helpers', () => {
  describe('hasUsableSleepStages', () => {
    it('rejects null, undefined, and empty objects', () => {
      expect(hasUsableSleepStages(null)).toBe(false);
      expect(hasUsableSleepStages(undefined)).toBe(false);
      expect(
        hasUsableSleepStages({
          remMin: null,
          deepMin: null,
          lightMin: null,
          awakeMin: null,
          inBedMin: null,
        })
      ).toBe(false);
    });

    it('rejects all-zero stage minutes', () => {
      expect(
        hasUsableSleepStages({
          remMin: 0,
          deepMin: 0,
          lightMin: 0,
          awakeMin: 0,
          inBedMin: 0,
        })
      ).toBe(false);
    });

    it('accepts when any stage has positive minutes', () => {
      expect(
        hasUsableSleepStages({
          remMin: 0,
          deepMin: 120,
          lightMin: null,
          awakeMin: null,
          inBedMin: null,
        })
      ).toBe(true);
    });
  });

  describe('normalizeLocalTime', () => {
    it('parses ISO timestamps to local HH:mm', () => {
      const result = normalizeLocalTime('2025-06-19T14:30:00.000Z');
      expect(result).not.toBeNull();
      expect(result!.includes(':')).toBe(true);
      const [h, m] = result!.split(':');
      expect(Number.isFinite(Number(h))).toBe(true);
      expect(Number.isFinite(Number(m))).toBe(true);
    });

    it('keeps plain HH:mm values', () => {
      expect(normalizeLocalTime('7:05')).toBe('7:05');
      expect(normalizeLocalTime('07:05')).toBe('7:05');
    });

    it('returns null for empty input', () => {
      expect(normalizeLocalTime(null)).toBe(null);
      expect(normalizeLocalTime('')).toBe(null);
      expect(normalizeLocalTime('   ')).toBe(null);
    });
  });

  describe('formatSleepStages', () => {
    it('formats non-empty stages', () => {
      const text = formatSleepStages({
        remMin: 90,
        deepMin: 60,
        lightMin: 120,
        awakeMin: 15,
        inBedMin: 285,
      });
      expect(text).toContain('deep 60m');
      expect(text).toContain('REM 90m');
    });

    it('returns empty string when no stage minutes', () => {
      expect(
        formatSleepStages({
          remMin: null,
          deepMin: null,
          lightMin: null,
          awakeMin: null,
          inBedMin: null,
        })
      ).toBe('');
    });
  });
});

describe('whoop day selection scenarios', () => {
  const trend = [
    {
      date: '2025-06-19',
      recovery: 57,
      strain: 13.1,
      sleepStages: {
        remMin: 133,
        deepMin: 120,
        lightMin: 174,
        awakeMin: 64,
        inBedMin: 427,
      },
      workouts: [{ type: 'walking', durationMin: 19, strain: 4, avgHr: 98, maxHr: null, calories: null, startTimeLocal: null }],
    },
    {
      date: '2025-06-22',
      recovery: 76,
      strain: 4,
      sleepStages: null,
      workouts: [],
    },
  ];

  function resolve(input: {
    todayDate: string;
    selectedDate: string | null;
    todaySleepStages?: typeof trend[0]['sleepStages'];
    todayWorkouts?: typeof trend[0]['workouts'];
  }) {
    const activeDate =
      input.selectedDate && trend.some((t) => t.date === input.selectedDate)
        ? input.selectedDate
        : input.todayDate;
    const trendDay = trend.find((t) => t.date === activeDate);
    const sleepStages =
      hasUsableSleepStages(trendDay?.sleepStages)
        ? trendDay!.sleepStages
        : activeDate === input.todayDate && hasUsableSleepStages(input.todaySleepStages)
          ? input.todaySleepStages!
          : null;
    const trendWorkouts = trendDay?.workouts ?? [];
    const workouts =
      activeDate === input.todayDate
        ? trendWorkouts.length > 0
          ? trendWorkouts
          : input.todayWorkouts ?? []
        : trendWorkouts;
    return { activeDate, sleepStages, workouts };
  }

  it('defaults to today when nothing selected', () => {
    const view = resolve({ todayDate: '2025-06-22', selectedDate: null });
    expect(view.activeDate).toBe('2025-06-22');
    expect(view.sleepStages).toBe(null);
    expect(view.workouts).toEqual([]);
  });

  it('shows historical sleep and workouts for a selected trend day', () => {
    const view = resolve({ todayDate: '2025-06-22', selectedDate: '2025-06-19' });
    expect(view.activeDate).toBe('2025-06-19');
    expect(view.sleepStages?.deepMin).toBe(120);
    expect(view.workouts).toHaveLength(1);
    expect(view.workouts[0].type).toBe('walking');
  });

  it('does not show today workouts when a historical day is selected', () => {
    const view = resolve({
      todayDate: '2025-06-22',
      selectedDate: '2025-06-19',
      todayWorkouts: [{ type: 'running', durationMin: 30, strain: 8, avgHr: 150, maxHr: null, calories: null, startTimeLocal: null }],
    });
    expect(view.workouts[0].type).toBe('walking');
  });

  it('falls back to today when selected date is stale / not in trend', () => {
    const view = resolve({
      todayDate: '2025-06-22',
      selectedDate: '2025-06-10',
      todayWorkouts: [{ type: 'running', durationMin: 30, strain: 8, avgHr: 150, maxHr: null, calories: null, startTimeLocal: null }],
    });
    expect(view.activeDate).toBe('2025-06-22');
    expect(view.workouts[0].type).toBe('running');
  });
});
