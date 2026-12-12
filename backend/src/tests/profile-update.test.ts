import { afterEach, describe, expect, it, vi } from 'vitest';
import { query, queryOne, withTransaction } from '../db/client';
import { updateUserProfile } from '../services/profile-update';

vi.mock('../db/client', () => ({ query: vi.fn(), queryOne: vi.fn(), withTransaction: vi.fn() }));
vi.mock('../services/ledger', () => ({
  logBodyweight: vi.fn(),
  resolveLatestWeightKg: vi.fn(),
  resolveLatestWeightEntry: vi.fn(),
}));
vi.mock('../utils/athlete-date', () => ({ resolveAthleteLocalDate: vi.fn().mockResolvedValue('2026-12-12') }));
vi.mock('../services/today-insights-llm', () => ({ invalidateTodayBriefCache: vi.fn() }));

const current = {
  id: 'active-phase',
  phase_type: 'recomp',
  target_weight_kg: '78',
  target_date: '2027-02-01',
  primary_goal_notes: 'Maintain strength',
  strength_goal_notes: 'Bench 80 kg',
};

afterEach(() => vi.clearAllMocks());

describe('changing the active profile phase', () => {
  it.each([
    [{ phaseType: 'maintain' }, '2027-02-01', 'Maintain strength'],
    [{ phaseType: 'maintain', targetDate: null, primaryGoalNotes: '' }, null, ''],
  ] as const)('preserves omitted goals and applies explicit edits (%j)', async (input, date, note) => {
    vi.mocked(withTransaction).mockImplementation((run) => run());
    vi.mocked(query).mockResolvedValue([]);
    vi.mocked(queryOne).mockImplementation(async (sql) => sql.includes('AS target_date') ? current : null);

    await updateUserProfile('athlete', input);

    expect(withTransaction).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('SET is_active = false'), ['active-phase']);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO goals_phases'), [
      'athlete', 'maintain', '78', date, note, 'Bench 80 kg',
    ]);
  });
});
