import OpenAI from 'openai';
import { createHash } from 'crypto';
import { NUTRITION_INSIGHT_SYSTEM_PROMPT } from '../prompts';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import type { MacroProgress, NutritionDayScore } from './nutrition-macro-status';
import type { NutritionMeal } from './nutrition';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const NUTRITION_INSIGHT_SCHEMA = {
  name: 'nutrition_day_insight',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      headline: { type: 'string' },
      summary: { type: 'string' },
      drivers: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            item: { type: 'string' },
            meal: { type: 'string' },
            macro: { type: 'string' },
            detail: { type: 'string' },
          },
          required: ['item', 'meal', 'macro', 'detail'],
        },
      },
      suggestion: { type: 'string' },
    },
    required: ['headline', 'summary', 'drivers', 'suggestion'],
  },
} as const;

export interface NutritionDayInsight {
  headline: string;
  summary: string;
  drivers: Array<{ item: string; meal: string; macro: string; detail: string }>;
  suggestion: string;
  source: 'llm' | 'rules';
}

const insightCache = new Map<string, { insight: NutritionDayInsight; at: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function insightCacheKey(userId: string, date: string, fingerprint: string): string {
  return `${userId}:${date}:${fingerprint}`;
}

export function buildNutritionInsightFingerprint(input: {
  macros: MacroProgress[];
  meals: NutritionMeal[];
}): string {
  const payload = {
    macros: input.macros.map((m) => `${m.key}:${m.eaten}:${m.status}`),
    meals: input.meals.map((m) => `${m.id}:${m.calories}:${m.fat}:${m.carbs}`),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function invalidateNutritionInsightCache(userId: string, date?: string): void {
  const prefix = date ? `${userId}:${date}:` : `${userId}:`;
  for (const key of insightCache.keys()) {
    if (key.startsWith(prefix)) insightCache.delete(key);
  }
}

function macrosOverBudget(macros: MacroProgress[]): MacroProgress[] {
  return macros.filter((m) => m.status === 'over');
}

function formatNutritionContext(input: {
  date: string;
  isToday: boolean;
  hour: number;
  macros: MacroProgress[];
  dayScore: NutritionDayScore;
  meals: NutritionMeal[];
  targets: { caloriesKcal: number; proteinG: number; fatG: number; carbsG: number };
}): string {
  const lines = [
    `Date: ${input.date}${input.isToday ? ` (today, hour ${input.hour})` : ''}`,
    `Day score: ${input.dayScore.label} — ${input.dayScore.summary}`,
    '',
    '## Macro totals vs targets',
    ...input.macros.map(
      (m) =>
        `${m.label}: ${m.eaten}${m.unit} / ${m.target}${m.unit} (${m.statusLabel}) — ${m.pctOfTarget}% of target`
    ),
    '',
    '## Meals and items (use ONLY these for drivers)',
  ];

  if (!input.meals.length) {
    lines.push('No meals logged.');
  }

  for (const meal of input.meals) {
    lines.push(
      '',
      `### ${meal.mealType} — ${meal.summary}`,
      `Meal totals: ${meal.calories} kcal · ${meal.protein}g P · ${meal.fat}g F · ${meal.carbs}g C · ${Math.round(meal.confidence * 100)}% confidence`
    );
    if (meal.items.length) {
      for (const item of meal.items) {
        lines.push(
          `- ${item.displayName} (${item.quantityG}g): ${item.calories} kcal · ${item.protein}g P · ${item.fat}g F · ${item.carbs}g C`
        );
      }
    } else {
      lines.push('- (no item breakdown — attribute to meal summary)');
    }
  }

  return lines.join('\n');
}

interface RankedDriver {
  item: string;
  meal: string;
  macro: string;
  value: number;
  sharePct: number;
}

function rankDrivers(
  meals: NutritionMeal[],
  macroKey: 'fat' | 'carbs' | 'calories',
  macroLabel: string
): RankedDriver[] {
  const rows: RankedDriver[] = [];
  for (const meal of meals) {
    if (meal.items.length) {
      for (const item of meal.items) {
        const value =
          macroKey === 'fat' ? item.fat : macroKey === 'carbs' ? item.carbs : item.calories;
        if (value <= 0) continue;
        rows.push({
          item: item.displayName,
          meal: meal.mealType,
          macro: macroLabel,
          value,
          sharePct: 0,
        });
      }
    } else {
      const value = macroKey === 'fat' ? meal.fat : macroKey === 'carbs' ? meal.carbs : meal.calories;
      if (value <= 0) continue;
      rows.push({
        item: meal.summary || meal.mealType,
        meal: meal.mealType,
        macro: macroLabel,
        value,
        sharePct: 0,
      });
    }
  }

  const total = rows.reduce((s, r) => s + r.value, 0);
  if (total <= 0) return [];

  for (const row of rows) {
    row.sharePct = Math.round((row.value / total) * 100);
  }

  return rows.sort((a, b) => b.value - a.value).slice(0, 4);
}

export function buildDeterministicNutritionInsight(input: {
  macros: MacroProgress[];
  meals: NutritionMeal[];
}): NutritionDayInsight | null {
  const overs = macrosOverBudget(input.macros);
  if (!overs.length || !input.meals.length) return null;

  const drivers: NutritionDayInsight['drivers'] = [];
  const headlineParts: string[] = [];

  for (const macro of overs) {
    const key =
      macro.key === 'fat' ? 'fat' : macro.key === 'carbs' ? 'carbs' : macro.key === 'calories' ? 'calories' : null;
    if (!key) continue;

    const delta =
      macro.goal === 'minimize' && macro.eaten > macro.target
        ? Math.round((macro.eaten - macro.target) * 10) / 10
        : null;

    if (delta != null && delta > 0) {
      headlineParts.push(`${macro.label.toLowerCase()} +${delta}${macro.unit}`);
    } else {
      headlineParts.push(`${macro.label.toLowerCase()} ahead of pace`);
    }

    const ranked = rankDrivers(
      input.meals,
      key,
      macro.label
    );
    for (const row of ranked.slice(0, 2)) {
      drivers.push({
        item: row.item,
        meal: row.meal,
        macro: row.macro,
        detail: `${row.value}${macro.unit === 'kcal' ? ' kcal' : 'g'} (${row.sharePct}% of logged ${macro.label.toLowerCase()})`,
      });
    }
  }

  if (!drivers.length) return null;

  const fatOver = overs.find((m) => m.key === 'fat' && m.eaten > m.target);
  const calOver = overs.find((m) => m.key === 'calories');
  const suggestion =
    fatOver && fatOver.eaten > fatOver.target
      ? 'Trim added fats (oil, cheese, nuts) at the next meal and favor lean protein + vegetables.'
      : calOver
        ? 'Keep protein high but choose lower-calorie sides for the rest of the day.'
        : 'Balance the next meal toward protein and fiber-heavy sides.';

  return {
    headline: headlineParts.length ? `Driven by ${headlineParts.join(' · ')}` : 'Macros ran high today',
    summary:
      fatOver && fatOver.eaten > fatOver.target
        ? `Fat is ${Math.round(fatOver.eaten - fatOver.target)}g over target (${fatOver.eaten}g vs ${fatOver.target}g). The items below contributed most.`
        : `Multiple macros are flagged over for this time of day. Top logged contributors are below.`,
    drivers: drivers.slice(0, 5),
    suggestion,
    source: 'rules',
  };
}

export async function generateNutritionDayInsight(
  userId: string,
  date: string,
  input: {
    isToday: boolean;
    hour: number;
    macros: MacroProgress[];
    dayScore: NutritionDayScore;
    meals: NutritionMeal[];
    targets: { caloriesKcal: number; proteinG: number; fatG: number; carbsG: number };
  }
): Promise<NutritionDayInsight | null> {
  const overs = macrosOverBudget(input.macros);
  if (overs.length < 2 && !overs.some((m) => m.goal === 'minimize' && m.eaten > m.target)) {
    return null;
  }
  if (!input.meals.length) return null;

  const fingerprint = buildNutritionInsightFingerprint({ macros: input.macros, meals: input.meals });
  const cacheKey = insightCacheKey(userId, date, fingerprint);
  const cached = insightCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.insight;
  }

  const fallback = buildDeterministicNutritionInsight(input);
  if (!isLlmConfigured()) {
    if (fallback) insightCache.set(cacheKey, { insight: fallback, at: Date.now() });
    return fallback;
  }

  const context = formatNutritionContext({ date, ...input });

  try {
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: NUTRITION_INSIGHT_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${context}\n\nExplain what ran over budget and which logged items/meals drove it. Be specific to the items listed.`,
        },
      ],
      response_format: jsonSchemaResponseFormat(NUTRITION_INSIGHT_SCHEMA, 'nutrition-insight'),
    });

    const parsed = JSON.parse(response.choices[0]?.message?.content || '{}');
    const insight: NutritionDayInsight = {
      headline: parsed.headline || fallback?.headline || 'Over budget today',
      summary: parsed.summary || fallback?.summary || input.dayScore.summary,
      drivers: Array.isArray(parsed.drivers) && parsed.drivers.length ? parsed.drivers : fallback?.drivers ?? [],
      suggestion: parsed.suggestion || fallback?.suggestion || 'Keep protein on track and lighten fats at the next meal.',
      source: 'llm',
    };

    insightCache.set(cacheKey, { insight, at: Date.now() });
    return insight;
  } catch (err) {
    logLlmError('nutrition-insight', err);
    if (fallback) insightCache.set(cacheKey, { insight: fallback, at: Date.now() });
    return fallback;
  }
}
