import type { AthleteContext } from './athlete-context';
import type { BuildAthleteContextOptions } from './athlete-context';

const CACHE_TTL_MS = 45_000;
const cache = new Map<string, { ctx: AthleteContext; at: number }>();

function canCache(options: BuildAthleteContextOptions): boolean {
  return !options.userQuery && !options.recentChat;
}

export function athleteContextCacheKey(userId: string, date: string): string {
  return `${userId}:${date}`;
}

export function getCachedAthleteContext(
  userId: string,
  date: string,
  options: BuildAthleteContextOptions
): AthleteContext | null {
  if (!canCache(options)) return null;
  const key = athleteContextCacheKey(userId, date);
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.at > CACHE_TTL_MS) return null;
  return hit.ctx;
}

export function setCachedAthleteContext(userId: string, date: string, ctx: AthleteContext): void {
  cache.set(athleteContextCacheKey(userId, date), { ctx, at: Date.now() });
}

export function invalidateAthleteContextCache(userId: string, date?: string): void {
  if (date) {
    cache.delete(athleteContextCacheKey(userId, date));
    return;
  }
  const prefix = `${userId}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}
