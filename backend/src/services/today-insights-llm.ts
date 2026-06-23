import type { TodayCoachBrief, TodayInsightSection } from '@ai-fitness-os/shared';
import { TODAY_INSIGHTS_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { TODAY_INSIGHTS_SYSTEM_PROMPT } from '../prompts';
import type { WhoopDayDetail } from './whoop-detail';
import { formatSleepStages, formatWhoopWorkoutLine } from './whoop-detail';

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

  sections.push({
    title: 'Recovery',
    summary: dashboard.recommendations.recovery,
    bullets: dashboard.readiness.whoopRecoveryPct != null
      ? [`WHOOP recovery ${Math.round(dashboard.readiness.whoopRecoveryPct)}%`, `Band: ${dashboard.recoveryBand}`]
      : [`Recovery band: ${dashboard.recoveryBand}`],
  });

  sections.push({
    title: 'Training',
    summary: dashboard.recommendations.workout,
    bullets: [
      dashboard.recommendations.cardio,
      dashboard.load.strainToday != null ? `Strain today: ${dashboard.load.strainToday}` : 'No strain data yet',
    ].filter(Boolean),
  });

  sections.push({
    title: 'Nutrition',
    summary: `${dashboard.nutrition.caloriesRemaining} kcal and ${dashboard.nutrition.proteinRemaining}g protein remaining.`,
    bullets: dashboard.nutrition.meals.length
      ? [`${dashboard.nutrition.meals.length} meal(s) logged`]
      : ['No meals logged yet — log food to tighten targets'],
  });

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

export async function generateTodayCoachBrief(
  userId: string,
  dashboard: TodayBriefInput,
  whoopDetail: WhoopDayDetail | null
): Promise<TodayCoachBrief> {
  const cacheKey = `${userId}:${dashboard.date}`;
  const cached = briefCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.brief;
  }

  const fallback = rulesFallbackBrief(dashboard);

  if (!process.env.OPENAI_API_KEY) {
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }

  try {
    const context = buildTodayLlmContext(dashboard, whoopDetail);
    const response = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: TODAY_INSIGHTS_SYSTEM_PROMPT },
        { role: 'user', content: `${context}\n\nWrite today's readable brief.` },
      ],
      response_format: { type: 'json_schema', json_schema: TODAY_INSIGHTS_SCHEMA },
    });

    const raw = JSON.parse(response.choices[0]?.message?.content || '{}');
    const brief: TodayCoachBrief = {
      headline: String(raw.headline || fallback.headline),
      priorityAction: String(raw.priority_action || fallback.priorityAction),
      sections: Array.isArray(raw.sections)
        ? raw.sections.map((s: { title?: string; summary?: string; bullets?: string[] }) => ({
            title: String(s.title ?? 'Insight'),
            summary: String(s.summary ?? ''),
            bullets: Array.isArray(s.bullets) ? s.bullets.map(String).slice(0, 3) : [],
          }))
        : fallback.sections,
      source: 'llm',
    };

    briefCache.set(cacheKey, { brief, at: Date.now() });
    return brief;
  } catch {
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }
}

/** Invalidate cache after WHOOP sync so next /today gets fresh LLM brief. */
export function invalidateTodayBriefCache(userId: string, date?: string) {
  if (date) briefCache.delete(`${userId}:${date}`);
  else {
    for (const key of briefCache.keys()) {
      if (key.startsWith(`${userId}:`)) briefCache.delete(key);
    }
  }
}
