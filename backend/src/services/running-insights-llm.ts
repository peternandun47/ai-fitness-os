import OpenAI from 'openai';
import { createHash } from 'crypto';
import { RUNNING_INSIGHTS_SYSTEM_PROMPT } from '../prompts';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import {
  avgPerWeekRunStats,
  describeFourWeekVolumeTrend,
  pickRollingWeeks,
  sumRunStatsFromWeeks,
  type RunningInsight,
  type RunningInsightsBundle,
  type RunningModalityStats,
  type RunningNarrativeInsight,
  type RunningWeekBucket,
  type RunningWeekOverWeek,
  type RunningWeeklyTarget,
} from './running-dashboard';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const RUNNING_NARRATIVE_SCHEMA = {
  name: 'running_narrative_insight',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      headline: { type: 'string' },
      summary: { type: 'string' },
      performance: { type: 'string' },
      health: { type: 'string' },
      suggestion: { type: 'string' },
    },
    required: ['headline', 'summary', 'performance', 'health', 'suggestion'],
  },
} as const;

const narrativeCache = new Map<string, { insight: RunningNarrativeInsight; at: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

export interface RunningInsightLlmContext {
  weeklyVolume: RunningWeekBucket[];
  currentWeekStart: string;
  thisWeekRun: RunningModalityStats;
  thisWeekWalk: RunningModalityStats;
  lastWeekRun: RunningModalityStats;
  wowRun: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  thisWeekMovingMinTotal: number;
  fourWeekAvgDistanceKm: number | null;
  recoveryBand?: string | null;
  loadCaution?: boolean;
  readiness?: string | null;
}

function narrativeCacheKey(userId: string, endDate: string, period: string, fingerprint: string): string {
  return `${userId}:${endDate}:${period}:${fingerprint}`;
}

function formatPace(paceMinPerKm: number): string {
  const min = Math.floor(paceMinPerKm);
  const sec = Math.round((paceMinPerKm - min) * 60);
  return `${min}:${sec.toString().padStart(2, '0')}/km`;
}

function weekDistanceTrail(weeks: RunningWeekBucket[]): string {
  return weeks.map((w) => String(w.run.distanceKm)).join(' → ');
}

export function buildRunningInsightContext(
  period: 'weekly' | 'monthly',
  endDate: string,
  ctx: RunningInsightLlmContext
): string {
  const lines: string[] = [`Period: ${period}`, `As of: ${endDate}`, ''];

  if (period === 'weekly') {
    const rolling4 = pickRollingWeeks(ctx.weeklyVolume, ctx.currentWeekStart, 4);
    const prior3 = rolling4.slice(0, -1);
    const prior3Avg = avgPerWeekRunStats(prior3);
    const trend = describeFourWeekVolumeTrend(rolling4);

    lines.push('## Last 4 weeks (run only, oldest → this week)');
    for (const w of rolling4) {
      const pace =
        w.run.avgPaceMinPerKm != null ? formatPace(w.run.avgPaceMinPerKm) : 'n/a';
      lines.push(
        `- Week ${w.weekStart}: ${w.run.sessions} runs, ${w.run.distanceKm} km, ${w.run.movingMin} min, pace ${pace}`
      );
    }
    lines.push(
      '',
      `3-week avg before this week: ${prior3Avg.distanceKm} km/wk, ${prior3Avg.movingMin} min/wk`,
      `This week: ${ctx.thisWeekRun.distanceKm} km, ${ctx.thisWeekRun.sessions} runs, ${ctx.thisWeekRun.movingMin} min`,
      `4-week distance trail (km): ${weekDistanceTrail(rolling4)}`,
      `Volume trend: ${trend}`
    );
  } else {
    const sorted = [...ctx.weeklyVolume].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
    const idx = sorted.findIndex((w) => w.weekStart === ctx.currentWeekStart);
    const endIdx = idx >= 0 ? idx + 1 : sorted.length;
    const recent4 = sorted.slice(Math.max(0, endIdx - 4), endIdx);
    const prior4 = sorted.slice(Math.max(0, endIdx - 8), Math.max(0, endIdx - 4));
    const recent = sumRunStatsFromWeeks(recent4);
    const prior = sumRunStatsFromWeeks(prior4);

    lines.push('## Last 8 weeks (run only)');
    for (const w of sorted.slice(Math.max(0, endIdx - 8), endIdx)) {
      lines.push(`- Week ${w.weekStart}: ${w.run.distanceKm} km, ${w.run.sessions} runs, ${w.run.movingMin} min`);
    }
    lines.push(
      '',
      `Recent 4 weeks total: ${recent.distanceKm} km, ${recent.sessions} runs, ${recent.movingMin} min`,
      `Prior 4 weeks total: ${prior.distanceKm} km, ${prior.sessions} runs, ${prior.movingMin} min`
    );
    if (prior.distanceKm > 0) {
      const pct = Math.round(((recent.distanceKm - prior.distanceKm) / prior.distanceKm) * 100);
      lines.push(`Month-over-month volume change: ${pct > 0 ? '+' : ''}${pct}%`);
    }
  }

  lines.push(
    '',
    '## This week vs last week (run)',
    `- Distance delta: ${ctx.wowRun.distanceKmDelta} km`,
    `- Runs delta: ${ctx.wowRun.runsDelta}`,
    `- Minutes delta: ${ctx.wowRun.movingMinDelta} min`,
    ctx.wowRun.avgPaceDeltaSec != null
      ? `- Pace delta: ${ctx.wowRun.avgPaceDeltaSec}s/km (positive = slower)`
      : '- Pace delta: n/a',
    '',
    '## Cardio & recovery',
    `- Run + walk minutes this week: ${ctx.thisWeekMovingMinTotal}`,
    `- Weekly cardio goal: ${ctx.weeklyTarget.minutesGoal} min (${ctx.weeklyTarget.minutesRemaining} remaining)`,
    ctx.fourWeekAvgDistanceKm != null
      ? `- 4-week run distance avg (prior weeks): ${ctx.fourWeekAvgDistanceKm} km/wk`
      : '',
    ctx.recoveryBand ? `- Recovery band: ${ctx.recoveryBand}` : '',
    ctx.readiness ? `- Readiness: ${ctx.readiness}` : '',
    ctx.loadCaution ? '- Load caution: yes (volume jump + poor recovery)' : ''
  );

  return lines.filter(Boolean).join('\n');
}

function insightFingerprint(
  period: 'weekly' | 'monthly',
  ctx: RunningInsightLlmContext,
  rules: RunningInsight[]
): string {
  const rolling4 = pickRollingWeeks(ctx.weeklyVolume, ctx.currentWeekStart, 4);
  const payload = {
    period,
    weeks: rolling4.map((w) => [w.weekStart, w.run.distanceKm, w.run.movingMin]),
    recovery: ctx.recoveryBand,
    load: ctx.loadCaution,
    rules: rules.map((r) => r.metric),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function buildDeterministicRunningNarrative(
  period: 'weekly' | 'monthly',
  rules: RunningInsight[]
): RunningNarrativeInsight | null {
  if (!rules.length) return null;
  const primary = rules[0];
  const secondary = rules[1];
  const headline =
    period === 'weekly'
      ? primary.title + ': ' + primary.metric.slice(0, 60)
      : 'Monthly check-in: ' + primary.metric.slice(0, 55);

  return {
    headline,
    summary: primary.body,
    performance: secondary?.category === 'pace' ? secondary.body : rules.find((r) => r.category === 'pace')?.body ?? primary.body,
    health: rules.find((r) => r.category === 'health')?.body ?? 'Regular aerobic work supports heart health and energy over time.',
    suggestion:
      period === 'weekly'
        ? 'Keep most miles easy; add one quality session only when recovery is green.'
        : 'Hold steady volume for 2 more weeks before adding distance or intensity.',
    source: 'rules',
  };
}

async function generateRunningNarrativeInsight(
  userId: string,
  endDate: string,
  period: 'weekly' | 'monthly',
  ctx: RunningInsightLlmContext,
  rules: RunningInsight[]
): Promise<RunningNarrativeInsight | null> {
  const hasData = rules.some((r) => !r.metric.toLowerCase().includes('no runs'));
  if (!hasData && ctx.thisWeekRun.sessions === 0) {
    return {
      headline: period === 'weekly' ? 'Light week so far' : 'Building your monthly picture',
      summary: 'Not enough recent run data for a strong trend yet.',
      performance: 'Short easy runs twice a week build the aerobic base every faster pace depends on.',
      health: 'Even 20-30 minutes of moderate cardio several times a week improves blood pressure and mood.',
      suggestion: 'Schedule one easy 20-30 min run when recovery allows.',
      source: 'rules',
    };
  }

  const fingerprint = insightFingerprint(period, ctx, rules);
  const cacheKey = narrativeCacheKey(userId, endDate, period, fingerprint);
  const cached = narrativeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.insight;
  }

  const fallback = buildDeterministicRunningNarrative(period, rules);
  if (!isLlmConfigured()) {
    if (fallback) narrativeCache.set(cacheKey, { insight: fallback, at: Date.now() });
    return fallback;
  }

  const context = buildRunningInsightContext(period, endDate, ctx);
  const ruleHints = rules.map((r) => `- [${r.category}] ${r.title}: ${r.metric}. ${r.body}`).join('\n');

  try {
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: RUNNING_INSIGHTS_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${context}\n\n## Rule-based signals (align with these; do not contradict)\n${ruleHints}\n\nWrite the ${period} running insight.`,
        },
      ],
      response_format: jsonSchemaResponseFormat(RUNNING_NARRATIVE_SCHEMA, 'running-insight'),
    });

    const parsed = JSON.parse(response.choices[0]?.message?.content || '{}');
    const insight: RunningNarrativeInsight = {
      headline: parsed.headline || fallback?.headline || 'Your running week',
      summary: parsed.summary || fallback?.summary || '',
      performance: parsed.performance || fallback?.performance || '',
      health: parsed.health || fallback?.health || '',
      suggestion: parsed.suggestion || fallback?.suggestion || 'Keep showing up. Consistency wins.',
      source: 'llm',
    };

    narrativeCache.set(cacheKey, { insight, at: Date.now() });
    return insight;
  } catch (err) {
    logLlmError(`running-insight-${period}`, err);
    if (fallback) narrativeCache.set(cacheKey, { insight: fallback, at: Date.now() });
    return fallback;
  }
}

export async function attachRunningInsightNarratives(
  userId: string,
  endDate: string,
  bundle: RunningInsightsBundle,
  ctx: RunningInsightLlmContext
): Promise<RunningInsightsBundle> {
  const [weeklyNarrative, monthlyNarrative] = await Promise.all([
    generateRunningNarrativeInsight(userId, endDate, 'weekly', ctx, bundle.weekly),
    generateRunningNarrativeInsight(userId, endDate, 'monthly', ctx, bundle.monthly),
  ]);

  return {
    ...bundle,
    weeklyNarrative,
    monthlyNarrative,
  };
}
