import type { TodayCoachBrief, TodayInsightSection } from '@ai-fitness-os/shared';
import { TODAY_INSIGHTS_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { TODAY_INSIGHTS_SYSTEM_PROMPT } from '../prompts';
import type { WhoopDayDetail } from './whoop-detail';
import { formatSleepStages, formatWhoopWorkoutLine } from './whoop-detail';
import {
  formatAthleteContextForToday,
  type AthleteContext,
} from './athlete-context';
import type { CardioSession } from './cardio-context';
import { buildTodayBriefFingerprint, todayBriefCacheKey, todayBriefCachePrefix } from './today-brief-cache';
import { invalidateAthleteContextCache } from './athlete-context-cache';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const briefCache = new Map<string, { brief: TodayCoachBrief; at: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

/** Snapshot passed to Today LLM — avoids circular import with today-dashboard. */
export interface TodayBriefInput {
  date: string;
  headline: string;
  verdict: string;
  dayType: string;
  recoveryBand: string;
  calorieAdjustmentReason: string | null;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
    fatEaten: number;
    carbsEaten: number;
    meals: Array<{ mealType: string; summary: string | null; calories: number; protein: number }>;
  };
  readiness: {
    whoopRecoveryPct: number | null;
    whoopSleepScore: number | null;
    sleepHours: number | null;
    hrvMs: number | null;
    hrvVsBaselinePct: number | null;
    restingHr: number | null;
  };
  load: {
    strainToday: number | null;
    strain7dAvg: number | null;
    weeklyHardDays: number;
    weeklyCardioMinutes: number;
    weeklyCardioGoalMinutes: number;
    weeklyRunKm: number;
    weeklyRideKm: number;
    activeCalories: number | null;
  };
  training: {
    todayWorkouts: Array<{ type: string; volumeKg: number }>;
    yesterdayType: string | null;
    todayActivities?: Array<{ title: string; kind: string }>;
    yesterdayActivities?: Array<{ title: string; kind: string }>;
  };
  recommendations: { workout: string; cardio: string; recovery: string };
  insights: Array<{ type: string; text: string }>;
  activeInjuries: Array<{ body_area: string; status: string }>;
  topSoreness: Array<[string, number]>;
  wearable: {
    whoopConnected: boolean;
    trend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
  };
  cardio?: {
    connected: boolean;
    weeklyMinutes?: number;
    todaySessions?: Array<{ summary: string }>;
  };
}

export function buildTodayLlmContext(dashboard: TodayBriefInput, whoopDetail: WhoopDayDetail | null): string {
  const lines: string[] = [
    '## Today',
    `Date: ${dashboard.date}`,
    `Verdict: ${dashboard.verdict}`,
    `Day type: ${dashboard.dayType}`,
    `Recovery band: ${dashboard.recoveryBand}`,
    `Headline (rules): ${dashboard.headline}`,
    '',
    '## Nutrition',
    `Eaten ${dashboard.nutrition.caloriesEaten}/${dashboard.nutrition.caloriesTarget} kcal (${dashboard.nutrition.caloriesRemaining} left)`,
    `Protein ${dashboard.nutrition.proteinEaten}/${dashboard.nutrition.proteinTarget}g (${dashboard.nutrition.proteinRemaining}g left)`,
    `Fat ${dashboard.nutrition.fatEaten}g · Carbs ${dashboard.nutrition.carbsEaten}g`,
    dashboard.calorieAdjustmentReason ? `Calorie note: ${dashboard.calorieAdjustmentReason}` : '',
    dashboard.nutrition.meals.length
      ? `Meals today: ${dashboard.nutrition.meals.map((m) => `${m.mealType} ${m.summary ?? 'logged'} (${m.calories} kcal)`).join('; ')}`
      : 'No meals logged yet.',
    '',
    '## WHOOP',
  ];

  if (dashboard.wearable.whoopConnected) {
    if (dashboard.readiness.whoopRecoveryPct != null) {
      lines.push(`Recovery: ${Math.round(dashboard.readiness.whoopRecoveryPct)}%`);
    }
    if (dashboard.load.strainToday != null) lines.push(`Strain today: ${dashboard.load.strainToday}`);
    if (dashboard.load.strain7dAvg != null) lines.push(`Strain 7d avg: ${dashboard.load.strain7dAvg}`);
    if (dashboard.readiness.whoopSleepScore != null) {
      lines.push(`Sleep score: ${Math.round(dashboard.readiness.whoopSleepScore)}%`);
    }
    if (dashboard.readiness.sleepHours != null) lines.push(`Sleep hours: ${dashboard.readiness.sleepHours}`);
    if (dashboard.readiness.hrvMs != null) lines.push(`HRV: ${Math.round(dashboard.readiness.hrvMs)} ms`);
    if (dashboard.readiness.hrvVsBaselinePct != null) {
      lines.push(`HRV vs baseline: ${dashboard.readiness.hrvVsBaselinePct}%`);
    }
    if (dashboard.readiness.restingHr != null) lines.push(`Resting HR: ${Math.round(dashboard.readiness.restingHr)} bpm`);
    if (dashboard.load.activeCalories != null) lines.push(`Active burn: ${dashboard.load.activeCalories} kcal`);
    if (whoopDetail?.sleepStages) {
      lines.push(`Sleep stages: ${formatSleepStages(whoopDetail.sleepStages)}`);
    }
    if (whoopDetail?.workouts.length) {
      lines.push('WHOOP workouts today:');
      for (const w of whoopDetail.workouts) lines.push(`  - ${formatWhoopWorkoutLine(w)}`);
    }
    if (dashboard.wearable.trend?.length) {
      const trend = dashboard.wearable.trend
        .map((d) => `${d.date}: ${d.recovery ?? '—'}% recovery, strain ${d.strain ?? '—'}`)
        .join('; ');
      lines.push(`7-day trend: ${trend}`);
    }
  } else {
    lines.push('Not connected.');
  }

  lines.push(
    '',
    '## Training load',
    `Hard days (7d): ${dashboard.load.weeklyHardDays}`,
    `Cardio minutes (7d): ${dashboard.load.weeklyCardioMinutes} (goal ${dashboard.load.weeklyCardioGoalMinutes})`,
    `${dashboard.load.weeklyRunKm} km run · ${dashboard.load.weeklyRideKm} km ride`,
    dashboard.training.todayWorkouts.length
      ? `Lifts today: ${dashboard.training.todayWorkouts.map((w) => `${w.type} ${w.volumeKg}kg vol`).join('; ')}`
      : `No lifts logged${dashboard.training.yesterdayType ? ` · yesterday ${dashboard.training.yesterdayType}` : ''}.`,
    dashboard.training.todayActivities?.length
      ? `Activities today: ${dashboard.training.todayActivities.map((a) => a.title).join(', ')}`
      : dashboard.training.yesterdayActivities?.length
        ? `Activities yesterday: ${dashboard.training.yesterdayActivities.map((a) => a.title).join(', ')}`
        : '',
    '',
    '## Coach recommendations (pre-computed — prefer these)',
    `Training: ${dashboard.recommendations.workout}`,
    `Cardio: ${dashboard.recommendations.cardio}`,
    `Recovery: ${dashboard.recommendations.recovery}`,
    '',
    '## Rules insights',
    dashboard.insights.length
      ? dashboard.insights.map((i) => `[${i.type}] ${i.text}`).join('\n')
      : 'None',
    '',
    '## Constraints',
    dashboard.activeInjuries.length
      ? dashboard.activeInjuries.map((i) => `${i.body_area} (${i.status})`).join(', ')
      : 'None',
    dashboard.topSoreness.length
      ? `Soreness: ${dashboard.topSoreness.map(([m, s]) => `${m} ${s}/10`).join(', ')}`
      : ''
  );

  if (dashboard.cardio?.connected) {
    lines.push(
      '',
      '## Strava',
      `Weekly cardio: ${dashboard.cardio.weeklyMinutes ?? dashboard.load.weeklyCardioMinutes} min`,
      dashboard.cardio.todaySessions?.length
        ? `Today: ${dashboard.cardio.todaySessions.map((s) => s.summary).join('; ')}`
        : 'No Strava sessions today.'
    );
  }

  return lines.filter(Boolean).join('\n');
}

export function rulesFallbackBrief(dashboard: TodayBriefInput): TodayCoachBrief {
  const sections: TodayInsightSection[] = [];

  const recoveryBullets: string[] = [];
  if (dashboard.readiness.whoopRecoveryPct != null) {
    recoveryBullets.push(`WHOOP recovery ${Math.round(dashboard.readiness.whoopRecoveryPct)}%`);
  }
  if (dashboard.readiness.whoopSleepScore != null) {
    recoveryBullets.push(`Sleep score ${Math.round(dashboard.readiness.whoopSleepScore)}%`);
  }
  if (dashboard.readiness.sleepHours != null) {
    recoveryBullets.push(`Sleep ${dashboard.readiness.sleepHours}h`);
  }
  if (dashboard.readiness.hrvVsBaselinePct != null) {
    recoveryBullets.push(`HRV ${dashboard.readiness.hrvVsBaselinePct > 0 ? '+' : ''}${Math.round(dashboard.readiness.hrvVsBaselinePct)}% vs baseline`);
  }
  recoveryBullets.push(`Recovery band: ${dashboard.recoveryBand}`);

  sections.push({
    title: 'Recovery',
    summary: dashboard.recommendations.recovery,
    bullets: recoveryBullets.slice(0, 4),
  });

  const trainingBullets: string[] = [
    dashboard.recommendations.cardio,
    dashboard.load.strainToday != null ? `Strain today: ${dashboard.load.strainToday}` : 'No strain data yet',
    `${dashboard.load.weeklyHardDays} hard day(s) in the last 7 days`,
    `${dashboard.load.weeklyCardioMinutes}/${dashboard.load.weeklyCardioGoalMinutes} min cardio this week`,
  ].filter(Boolean);

  const recent =
    dashboard.training.todayActivities?.length
      ? dashboard.training.todayActivities
      : dashboard.training.yesterdayActivities;
  if (recent?.length) {
    const when = dashboard.training.todayActivities?.length ? 'Today' : 'Yesterday';
    trainingBullets.push(`${when}: ${recent.map((a) => a.title).join(', ')}`);
  }

  sections.push({
    title: 'Training',
    summary: dashboard.recommendations.workout,
    bullets: trainingBullets.slice(0, 4),
  });

  const nutritionBullets: string[] = [
    `${dashboard.nutrition.caloriesRemaining} kcal remaining`,
    `${dashboard.nutrition.proteinRemaining}g protein remaining`,
  ];
  if (dashboard.nutrition.meals.length) {
    nutritionBullets.push(`${dashboard.nutrition.meals.length} meal(s) logged today`);
    const last = dashboard.nutrition.meals[dashboard.nutrition.meals.length - 1];
    if (last?.summary) nutritionBullets.push(`Last log: ${last.summary}`);
  } else {
    nutritionBullets.push('No meals logged yet. Log food to tighten targets.');
  }

  sections.push({
    title: 'Nutrition',
    summary: `${dashboard.nutrition.caloriesEaten}/${dashboard.nutrition.caloriesTarget} kcal eaten. ${dashboard.nutrition.proteinEaten}/${dashboard.nutrition.proteinTarget}g protein.`,
    bullets: nutritionBullets.slice(0, 4),
  });

  const flagBullets = dashboard.insights
    .filter((i) => i.type === 'block' || i.type === 'warn' || i.type === 'cap')
    .map((i) => i.text)
    .slice(0, 4);
  if (dashboard.topSoreness.length) {
    flagBullets.push(
      `Soreness: ${dashboard.topSoreness.map(([m, s]) => `${m.replace(/_/g, ' ')} ${s}/10`).join(', ')}`
    );
  }
  if (dashboard.activeInjuries.length) {
    flagBullets.push(
      `Injuries: ${dashboard.activeInjuries.map((i) => `${i.body_area.replace(/_/g, ' ')} (${i.status})`).join(', ')}`
    );
  }
  if (flagBullets.length) {
    sections.push({
      title: 'Constraints',
      summary: 'Active limits and flags shaping today\'s plan.',
      bullets: flagBullets.slice(0, 4),
    });
  }

  const suggest = dashboard.insights.filter((i) => i.type === 'suggest').map((i) => i.text);
  if (suggest.length) {
    sections.push({
      title: 'Opportunities',
      summary: 'Small wins that fit today\'s recovery and schedule.',
      bullets: suggest.slice(0, 4),
    });
  }

  const block = dashboard.insights.find((i) => i.type === 'block');
  const priorityAction = block
    ? block.text
    : dashboard.nutrition.proteinRemaining > 40
      ? `Prioritize ${Math.round(dashboard.nutrition.proteinRemaining)}g protein today`
      : dashboard.recommendations.workout.split('.')[0];

  return {
    headline: dashboard.headline,
    priorityAction,
    sections,
    source: 'rules',
  };
}

export function athleteContextToTodayBriefInput(
  ctx: AthleteContext,
  extras: {
    headline: string;
    verdict: string;
    insights: Array<{ type: string; text: string }>;
    cardioGoalMinutes: number;
  }
): TodayBriefInput {
  const f = ctx.facts;
  return {
    date: ctx.date,
    headline: extras.headline,
    verdict: extras.verdict,
    dayType: f.dayType,
    recoveryBand: f.recovery.band,
    calorieAdjustmentReason: f.calorieAdjustmentReason,
    nutrition: {
      caloriesEaten: f.nutrition.caloriesEaten,
      caloriesTarget: f.nutrition.caloriesTarget,
      caloriesRemaining: f.nutrition.caloriesRemaining,
      proteinEaten: f.nutrition.proteinEaten,
      proteinTarget: f.nutrition.proteinTarget,
      proteinRemaining: f.nutrition.proteinRemaining,
      fatEaten: f.nutrition.fatEaten,
      carbsEaten: f.nutrition.carbsEaten,
      meals: [],
    },
    readiness: {
      whoopRecoveryPct: f.recovery.whoopRecoveryPct,
      whoopSleepScore: f.recovery.whoopSleepScore,
      sleepHours: f.recovery.sleepHours,
      hrvMs: f.recovery.hrvMs,
      hrvVsBaselinePct: f.recovery.hrvVsBaselinePct,
      restingHr: f.recovery.restingHr,
    },
    load: {
      strainToday: f.load.strainToday,
      strain7dAvg: f.load.strain7dAvg,
      weeklyHardDays: f.load.weeklyHardDays,
      weeklyCardioMinutes: f.load.weeklyCardioMinutes,
      weeklyCardioGoalMinutes: extras.cardioGoalMinutes,
      weeklyRunKm: f.load.weeklyRunKm,
      weeklyRideKm: f.load.weeklyRideKm,
      activeCalories: f.load.activeCalories,
    },
    training: {
      todayWorkouts: ctx.todayWorkouts.map((w) => ({ type: w.type, volumeKg: w.volumeKg })),
      yesterdayType: ctx.recommendationInput.yesterdayWorkoutType,
      todayActivities: ctx.todayActivities.map((a) => ({ title: a.title, kind: a.kind })),
      yesterdayActivities: ctx.yesterdayActivities.map((a) => ({ title: a.title, kind: a.kind })),
    },
    recommendations: f.recommendations,
    insights: extras.insights,
    activeInjuries: ctx.activeInjuries,
    topSoreness: ctx.topSoreness,
    wearable: {
      whoopConnected: f.wearable.whoopConnected,
    },
    cardio: ctx.recommendationInput.cardio?.connected
      ? {
          connected: true,
          weeklyMinutes: ctx.recommendationInput.cardio.weeklyMinutes,
          todaySessions: ctx.recommendationInput.cardio.todaySessions.map((s: CardioSession) => ({
            summary: `${s.sport} ${s.durationMin}min`,
          })),
        }
      : { connected: false },
  };
}

export async function generateTodayCoachBrief(
  userId: string,
  athleteContext: AthleteContext,
  extras: {
    headline: string;
    verdict: string;
    insights: Array<{ type: string; text: string }>;
    cardioGoalMinutes: number;
    whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
  }
): Promise<TodayCoachBrief> {
  const fingerprint = buildTodayBriefFingerprint(athleteContext, {
    verdict: extras.verdict,
    insights: extras.insights,
  });
  const cacheKey = todayBriefCacheKey(userId, athleteContext.date, fingerprint);
  const cached = briefCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.brief;
  }

  const dashboard = athleteContextToTodayBriefInput(athleteContext, extras);
  const fallback = rulesFallbackBrief(dashboard);

  if (!isLlmConfigured()) {
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }

  try {
    const context = formatAthleteContextForToday(athleteContext, {
      ...extras,
      whoopTrend: extras.whoopTrend,
    });
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: TODAY_INSIGHTS_SYSTEM_PROMPT },
        { role: 'user', content: `${context}\n\nWrite today's readable brief.` },
      ],
      response_format: jsonSchemaResponseFormat(TODAY_INSIGHTS_SCHEMA, 'today-brief'),
    });

    const raw = JSON.parse(response.choices[0]?.message?.content || '{}');
    const brief: TodayCoachBrief = {
      headline: String(raw.headline || fallback.headline),
      priorityAction: String(raw.priority_action || fallback.priorityAction),
      sections: Array.isArray(raw.sections)
        ? raw.sections.map((s: { title?: string; summary?: string; bullets?: string[] }) => ({
            title: String(s.title ?? 'Insight'),
            summary: String(s.summary ?? ''),
            bullets: Array.isArray(s.bullets) ? s.bullets.map(String).slice(0, 4) : [],
          }))
        : fallback.sections,
      source: 'llm',
    };

    briefCache.set(cacheKey, { brief, at: Date.now() });
    return brief;
  } catch (err) {
    logLlmError('today-brief', err);
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }
}

/** Invalidate cached briefs after logs, syncs, or profile changes. */
export function invalidateTodayBriefCache(userId: string, date?: string) {
  const prefix = todayBriefCachePrefix(userId, date);
  for (const key of briefCache.keys()) {
    if (key.startsWith(prefix)) briefCache.delete(key);
  }
  invalidateAthleteContextCache(userId, date);
}
