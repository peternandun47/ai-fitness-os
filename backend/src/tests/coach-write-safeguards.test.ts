import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ query: vi.fn(), queryOne: vi.fn() }));
const ledger = vi.hoisted(() => ({ clearDayMeals: vi.fn(), lockDiaryDay: vi.fn() }));

vi.mock('../db/client', () => ({
  ...db,
  withTransaction: (run: () => Promise<unknown>) => run(),
}));
vi.mock('../services/ledger', () => ({
  ...ledger,
  dedupeMealsByType: vi.fn(),
  replaceDayMealsWithMacroEstimates: vi.fn(),
}));
vi.mock('../services/today-insights-llm', () => ({ invalidateTodayBriefCache: vi.fn() }));
vi.mock('../services/athlete-context-cache', () => ({ invalidateAthleteContextCache: vi.fn() }));
vi.mock('../utils/athlete-date', () => ({ resolveAthleteLocalDate: async () => '2026-12-11' }));

import { confirmDiaryChange, proposeDiaryChange } from '../services/diary-confirmation';
import { retryableWrite } from '../services/retryable-write';
import { approveWeeklyAdjustments } from '../services/weekly-review';

const userId = 'athlete';
const date = '2026-12-11';
const meal = { id: 'meal-1', updated_at: 'original', meal_type: 'lunch' };

beforeEach(() => {
  vi.resetAllMocks();
  ledger.lockDiaryDay.mockResolvedValue({ id: 'day-1' });
});

describe('diary confirmation', () => {
  it('stores a preview and only clears the original diary after exact confirmation', async () => {
    db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([meal]).mockResolvedValueOnce([]);
    const response = await proposeDiaryChange(userId, date, { kind: 'clear' });
    const code = response.match(/confirm diary ([0-9a-f]+)/)![1];
    expect(ledger.clearDayMeals).not.toHaveBeenCalled();
    await expect(confirmDiaryChange(userId, `would typing confirm diary ${code} work?`)).resolves.toBeNull();

    db.queryOne.mockResolvedValueOnce({ log_date: date, meal_snapshot: [meal], change_json: { kind: 'clear' } });
    db.query.mockResolvedValueOnce([meal]);
    ledger.clearDayMeals.mockResolvedValueOnce({ clearedCount: 1 });
    await expect(confirmDiaryChange(userId, `confirm diary ${code}`)).resolves.toMatchObject({
      metadata: { actions: ['clear_day_meals'] },
    });
    expect(ledger.clearDayMeals).toHaveBeenCalledOnce();
  });

  it('leaves the diary intact when an entry changed after preview', async () => {
    db.queryOne.mockResolvedValueOnce({ log_date: date, meal_snapshot: [meal], change_json: { kind: 'clear' } });
    db.query.mockResolvedValueOnce([{ ...meal, updated_at: 'edited' }]);
    await expect(confirmDiaryChange(userId, 'confirm diary 0123456789abcdef')).resolves.toMatchObject({
      response: expect.stringContaining('diary changed'),
    });
    expect(ledger.clearDayMeals).not.toHaveBeenCalled();
  });
});

describe('weekly review approvals', () => {
  it('rejects a stale amount and leaves the target intact', async () => {
    db.queryOne.mockResolvedValueOnce({ adjustments_json: { proposedCalorieChange: -100 } });
    await expect(approveWeeklyAdjustments(userId, date, 100)).rejects.toMatchObject({ status: 409 });
    expect(db.queryOne).toHaveBeenCalledOnce();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('replays the original approved target without applying the change again', async () => {
    const approvedAt = new Date();
    db.queryOne.mockResolvedValueOnce({
      adjustments_json: { proposedCalorieChange: -100 },
      approved_at: approvedAt,
      approved_calories_kcal: 1900,
    });
    await expect(approveWeeklyAdjustments(userId, date, -100)).resolves.toEqual({
      approvedAt, newCalories: 1900, applied: false,
    });
    expect(db.queryOne).toHaveBeenCalledOnce();
  });
});

describe('retryable writes', () => {
  it('replays an acknowledged write and rejects reuse with different input', async () => {
    const run = vi.fn().mockResolvedValue({ workoutId: 'workout-1' });
    const key = 'workout-request-0001';
    const input = { text: 'bench press' };
    db.query.mockResolvedValueOnce([{}]).mockResolvedValueOnce([]).mockResolvedValue([]);
    await retryableWrite(userId, key, 'workout/log', input, run);
    const [, , fingerprint] = db.query.mock.calls[0][1];
    db.queryOne.mockResolvedValue({ fingerprint, response_json: { workoutId: 'workout-1' } });
    await expect(retryableWrite(userId, key, 'workout/log', input, run)).resolves.toEqual({ workoutId: 'workout-1' });
    await expect(retryableWrite(userId, key, 'workout/log', { text: 'squats' }, run)).rejects.toMatchObject({ status: 409 });
    expect(run).toHaveBeenCalledOnce();
  });
});
