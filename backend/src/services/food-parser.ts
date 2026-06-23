import type { FoodParseResult, FoodParseItem } from '@ai-fitness-os/shared';
import { FOOD_PARSER_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { query } from '../db/client';
import { computeMacrosForQuantity, rawToCookedWeight } from './calculations';
import { FOOD_PARSER_SYSTEM_PROMPT } from '../prompts/food-parser';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

interface FoodRow {
  id: string;
  name: string;
  name_aliases: string[];
  prep_states_json: Record<string, { calories: number; protein: number; fat: number; carbs: number }>;
  yield_factor_raw_to_cooked: number | null;
  default_portions_json: Record<string, number>;
}

export interface ResolvedMealItem {
  displayName: string;
  foodId: string | null;
  quantityG: number;
  prepState: 'raw' | 'cooked';
  caloriesBest: number;
  caloriesMin: number;
  caloriesMax: number;
  proteinBest: number;
  fatBest: number;
  carbsBest: number;
  confidence: number;
  assumptions: string[];
}

export async function parseFoodText(text: string, userId?: string): Promise<FoodParseResult> {
  if (!isLlmConfigured()) {
    return parseFoodFallback(text);
  }

  try {
    const response = await openai.chat.completions.create({
      model: llmModel(),
    messages: [
      { role: 'system', content: FOOD_PARSER_SYSTEM_PROMPT },
      { role: 'user', content: text },
    ],
    response_format: jsonSchemaResponseFormat(FOOD_PARSER_SCHEMA, 'food-parser'),
    });

    const content = response.choices[0]?.message?.content;
    if (!content) return parseFoodFallback(text);

    const parsed = JSON.parse(content);
    return {
      items: parsed.items.map((i: Record<string, unknown>) => ({
        name: i.name as string,
        quantity: i.quantity as number,
        unit: i.unit as string,
        prepState: (i.prep_state as 'raw' | 'cooked') ?? 'cooked',
        cookingMethod: i.cooking_method as string | undefined,
        oilMentioned: i.oil_mentioned as boolean,
        confidence: i.confidence as number,
        assumptions: i.assumptions as string[],
      })),
      mealType: parsed.meal_type ?? undefined,
      needsClarification: parsed.needs_clarification ?? [],
    };
  } catch (err) {
    logLlmError('food-parser', err);
    return parseFoodFallback(text);
  }
}

function parseFoodFallback(text: string): FoodParseResult {
  const items: FoodParseItem[] = [];
  const lower = text.toLowerCase();

  const patterns: Array<{ regex: RegExp; name: string; defaultQty: number; unit: string }> = [
    { regex: /(\d+)\s*roti/i, name: 'Roti medium', defaultQty: 40, unit: 'g' },
    { regex: /(\d+)\s*idli/i, name: 'Idli', defaultQty: 42, unit: 'g' },
    { regex: /(\d+)\s*egg/i, name: 'Egg whole boiled', defaultQty: 50, unit: 'g' },
    { regex: /rajma/i, name: 'Rajma', defaultQty: 150, unit: 'g' },
    { regex: /sambar/i, name: 'Sambar thick', defaultQty: 200, unit: 'g' },
    { regex: /curd|dahi/i, name: 'Curd plain', defaultQty: 150, unit: 'g' },
    { regex: /paneer/i, name: 'Paneer raw', defaultQty: 100, unit: 'g' },
    { regex: /chicken/i, name: 'Chicken curry home', defaultQty: 150, unit: 'g' },
    { regex: /rice|chawal/i, name: 'Basmati rice cooked', defaultQty: 150, unit: 'g' },
    { regex: /dal(?!i)/i, name: 'Dal tadka', defaultQty: 200, unit: 'g' },
  ];

  for (const p of patterns) {
    const match = lower.match(p.regex);
    if (match) {
      const count = match[1] ? parseInt(match[1], 10) : 1;
      items.push({
        name: p.name,
        quantity: p.defaultQty * count,
        unit: p.unit,
        prepState: 'cooked',
        confidence: 0.65,
        assumptions: [`Fallback parser: ${count}× ${p.name}`],
      });
    }
  }

  if (items.length === 0) {
    items.push({
      name: 'Mixed meal',
      quantity: 300,
      unit: 'g',
      prepState: 'cooked',
      confidence: 0.3,
      assumptions: ['Unrecognized items. Generic estimate used.'],
    });
  }

  return { items, needsClarification: items.some((i) => i.confidence < 0.5) ? ['Please confirm portions'] : [] };
}

export async function resolveFoodItems(
  items: FoodParseItem[],
  userId?: string,
  oilUsage: 'low' | 'medium' | 'high' = 'medium'
): Promise<ResolvedMealItem[]> {
  const resolved: ResolvedMealItem[] = [];

  for (const item of items) {
    const food = await findFood(item.name, userId);
    let quantityG = item.quantity;

    if (item.unit === 'piece' || item.unit === 'pieces') {
      const portionKey = 'piece_g';
      const portion = food?.default_portions_json?.[portionKey] ?? 40;
      quantityG = portion * item.quantity;
    } else if (item.unit === 'cup' || item.unit === 'cups') {
      quantityG = (food?.default_portions_json?.cup_g ?? 200) * item.quantity;
    } else if (item.unit === 'tbsp' || item.unit === 'tsp') {
      quantityG = (item.unit === 'tbsp' ? 15 : 5) * item.quantity;
    }

    const prepState = item.prepState ?? 'cooked';
    let per100 = food?.prep_states_json?.[prepState] ?? food?.prep_states_json?.cooked;

    if (prepState === 'raw' && food?.yield_factor_raw_to_cooked && item.prepState === 'raw') {
      quantityG = rawToCookedWeight(quantityG, food.yield_factor_raw_to_cooked);
      per100 = food?.prep_states_json?.cooked ?? per100;
    }

    if (!per100) {
      per100 = { calories: 150, protein: 5, fat: 5, carbs: 20 };
    }

    const macros = computeMacrosForQuantity(per100, quantityG);
    const assumptions = [...item.assumptions];

    if (item.oilMentioned || item.cookingMethod?.includes('fried')) {
      const oilTsp = oilUsage === 'high' ? 2 : oilUsage === 'low' ? 0.5 : 1;
      const oilCals = oilTsp * 5 * 9;
      macros.best += oilCals;
      macros.min += oilCals * 0.8;
      macros.max += oilCals * 1.3;
      assumptions.push(`Added ~${oilTsp} tsp oil estimate`);
    }

    resolved.push({
      displayName: item.name,
      foodId: food?.id ?? null,
      quantityG,
      prepState: 'cooked',
      caloriesBest: macros.best,
      caloriesMin: macros.min,
      caloriesMax: macros.max,
      proteinBest: macros.protein,
      fatBest: macros.fat,
      carbsBest: macros.carbs,
      confidence: item.confidence,
      assumptions,
    });
  }

  return resolved;
}

async function findFood(name: string, userId?: string): Promise<FoodRow | null> {
  const normalized = name.toLowerCase().trim();

  if (userId) {
    const alias = await query<FoodRow & { mapped_food_id: string }>(
      `SELECT f.* FROM user_food_aliases a
       JOIN nutrition_food_database f ON f.id = a.mapped_food_id
       WHERE a.user_id = $1 AND lower(a.alias_text) = $2`,
      [userId, normalized]
    );
    if (alias[0]) return alias[0];
  }

  const exact = await query<FoodRow>(
    `SELECT * FROM nutrition_food_database WHERE lower(name) = $1 LIMIT 1`,
    [normalized]
  );
  if (exact[0]) return exact[0];

  const aliasMatch = await query<FoodRow>(
    `SELECT * FROM nutrition_food_database WHERE $1 = ANY(SELECT lower(unnest(name_aliases))) LIMIT 1`,
    [normalized]
  );
  if (aliasMatch[0]) return aliasMatch[0];

  const fuzzy = await query<FoodRow>(
    `SELECT * FROM nutrition_food_database
     WHERE name ILIKE $1 OR $2 ILIKE ANY(name_aliases)
     ORDER BY length(name) ASC LIMIT 1`,
    [`%${normalized}%`, normalized]
  );
  return fuzzy[0] ?? null;
}

export function aggregateMealTotals(items: ResolvedMealItem[]) {
  return {
    caloriesBest: items.reduce((s, i) => s + i.caloriesBest, 0),
    caloriesMin: items.reduce((s, i) => s + i.caloriesMin, 0),
    caloriesMax: items.reduce((s, i) => s + i.caloriesMax, 0),
    proteinBest: Math.round(items.reduce((s, i) => s + i.proteinBest, 0) * 10) / 10,
    fatBest: Math.round(items.reduce((s, i) => s + i.fatBest, 0) * 10) / 10,
    carbsBest: Math.round(items.reduce((s, i) => s + i.carbsBest, 0) * 10) / 10,
    confidence: items.length ? items.reduce((s, i) => s + i.confidence, 0) / items.length : 0,
    assumptions: items.flatMap((i) => i.assumptions),
  };
}
