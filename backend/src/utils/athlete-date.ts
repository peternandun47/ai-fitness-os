import { queryOne } from '../db/client';
import { localDateInTimezone } from './dates';

export async function getUserTimezone(userId: string): Promise<string> {
  const row = await queryOne<{ timezone: string }>('SELECT timezone FROM users WHERE id = $1', [userId]);
  const tz = row?.timezone?.trim();
  return tz || 'UTC';
}

/** Resolve the athlete's local calendar date (profile timezone), unless a date override is provided. */
export async function resolveAthleteLocalDate(
  userId: string,
  options?: { queryDate?: string | null; now?: Date }
): Promise<string> {
  const override = options?.queryDate?.trim().slice(0, 10);
  if (override) return override;
  const timezone = await getUserTimezone(userId);
  return localDateInTimezone(options?.now ?? new Date(), timezone);
}
