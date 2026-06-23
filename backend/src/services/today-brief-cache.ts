import { createHash } from 'crypto';
import type { AthleteContext } from './athlete-context';

/** Fingerprint of coach-relevant state — brief regenerates when this changes. */
export function buildTodayBriefFingerprint(
  ctx: AthleteContext,
  extras: {
    verdict: string;
    insights: Array<{ type: string; text: string }>;
  }
): string {
  const f = ctx.facts;
  const payload = {
    verdict: extras.verdict,
    decision: f.rules.decision,
    blocks: f.rules.hardBlocks,
    caloriesEaten: f.nutrition.caloriesEaten,
    proteinEaten: f.nutrition.proteinEaten,
    mealCount: f.nutrition.mealCount,
    strain: f.load.strainToday,
    recovery: f.recovery.whoopRecoveryPct,
    todayActs: ctx.todayActivities.length,
    yesterdayActs: ctx.yesterdayActivities.length,
    lifts: ctx.todayWorkouts.length,
    soreness: ctx.topSoreness,
    insights: extras.insights.map((i) => i.text),
    illness: f.illnessFlag,
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function todayBriefCacheKey(userId: string, date: string, fingerprint: string): string {
  return `${userId}:${date}:${fingerprint}`;
}

export function todayBriefCachePrefix(userId: string, date?: string): string {
  return date ? `${userId}:${date}:` : `${userId}:`;
}
