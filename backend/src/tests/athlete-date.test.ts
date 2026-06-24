import { describe, it, expect } from 'vitest';
import { addDaysIso, localDateInTimezone } from '../utils/dates';

describe('athlete local dates', () => {
  it('localDateInTimezone uses IANA timezone, not UTC midnight', () => {
    // 2026-06-23 22:00 UTC = 2026-06-24 03:30 in Asia/Kolkata
    const now = new Date('2026-06-23T22:00:00.000Z');
    expect(localDateInTimezone(now, 'UTC')).toBe('2026-06-23');
    expect(localDateInTimezone(now, 'Asia/Kolkata')).toBe('2026-06-24');
  });

  it('addDaysIso shifts calendar dates safely', () => {
    expect(addDaysIso('2026-06-24', -1)).toBe('2026-06-23');
    expect(addDaysIso('2026-06-01', -1)).toBe('2026-05-31');
  });
});
