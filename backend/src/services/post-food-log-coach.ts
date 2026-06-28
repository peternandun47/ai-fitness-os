import { getTodayState } from './ledger';
import { buildDailyRecommendation } from './recommendation-engine';
import { buildRecommendationInputFromState } from './wearable-coaching';
import { macroTargetsFromCalories } from './nutrition-macro-status';
import type { FoodLogTotals } from './unified-activity-log';

export type FoodLogKind = 'meal' | 'day_total' | 'clear' | 'fiber';

export async function buildPostFoodLogCoachMessage(
  userId: string,
  date: string,
  opts: {
    totals?: FoodLogTotals;
    kind: FoodLogKind;
    userMessage?: string;
    estimateAssumptions?: string[];
    confidence?: number;
  }
): Promise<string> {
  if (opts.kind === 'clear') {
    return 'Diary cleared for today. Log your next meal or send a day macro total when you have one.';
  }

  const totals = opts.totals;
  if (!totals) {
    return 'Saved to your diary.';
  }

  const state = await getTodayState(userId, date);
  const profile =
    state.profile ?? {
      base_calories_kcal: 0,
      base_protein_g: 0,
      leg_day_calorie_bump: 0,
      sports: [] as string[],
    };
  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);
  const n = rec.nutrition;
  const targets = macroTargetsFromCalories(n.caloriesTarget, n.proteinTarget);
  const fat = Math.round(totals.fatBest ?? 0);
  const carbs = totals.carbsBest != null ? Math.round(totals.carbsBest) : null;
  const cal = Math.round(totals.caloriesBest);
  const pro = Math.round(totals.proteinBest);
  const fiber = totals.fiberBest != null ? Math.round(totals.fiberBest * 10) / 10 : null;

  const lines: string[] = [];
  if (opts.kind === 'day_total') {
    lines.push(
      `Logged your day so far at ~${cal} kcal, ~${pro}g protein, ~${fat}g fat${carbs != null ? `, ~${carbs}g carbs` : ''}${fiber != null ? `, ~${fiber}g fiber` : ''}.`
    );
  } else {
    lines.push(`Logged that at ~${cal} kcal and ~${pro}g protein.`);
  }

  const fatOver = n.fatEaten > targets.fatG;
  const proteinShort = n.proteinRemaining > 10;
  const proteinHit = n.proteinRemaining <= 0;
  const read: string[] = [];

  if (fatOver) read.push(`fat is the gap (${n.fatEaten}g vs ~${targets.fatG}g target)`);
  if (proteinShort) read.push(`~${Math.round(n.proteinRemaining)}g protein still to find`);
  else if (proteinHit) read.push('protein is banked');

  if (n.caloriesRemaining > 0) {
    read.push(`~${Math.round(n.caloriesRemaining)} kcal left in the budget`);
  } else if (n.caloriesRemaining <= 0) {
    read.push('calories are at or over target');
  }

  if (read.length) {
    lines.push(`Where you stand now: ${read.join(', ')}.`);
  }

  if (fatOver && n.caloriesRemaining > 80) {
    lines.push(
      `Use remaining calories on lean protein (chicken, fish, curd, egg whites) and keep added oils, cheese, and nuts light.`
    );
  } else if (proteinShort && n.caloriesRemaining > 100) {
    lines.push(
      `You can still close protein inside ${Math.round(n.caloriesRemaining)} kcal if the next meal stays lean.`
    );
  } else if (opts.kind === 'day_total' && !fatOver && proteinHit && n.caloriesRemaining > 50) {
    lines.push(`Solid macro position for the day. Finish without forcing extra food.`);
  } else if (!proteinShort && !fatOver) {
    lines.push(`Macros look balanced against your targets.`);
  }

  const userRanges = opts.userMessage?.match(/(\d+)\s*[–-]\s*(\d+)/g);
  if (userRanges?.length && opts.kind === 'day_total') {
    lines.push(`I used the midpoint of the ranges you sent and saved that as today's total.`);
  }

  if (
    opts.kind === 'meal' &&
    opts.confidence != null &&
    opts.confidence < 0.75 &&
    opts.estimateAssumptions?.length
  ) {
    const note = opts.estimateAssumptions.slice(0, 2).join(' ');
    lines.push(`Estimate note: ${note}. Reply with your kcal or macros if that's off.`);
  }

  return lines.join(' ');
}

export function foodDiaryActivityChip(kind: FoodLogKind): string {
  switch (kind) {
    case 'day_total':
      return 'Day total saved to diary';
    case 'fiber':
      return 'Fiber updated in diary';
    case 'clear':
      return 'Diary cleared';
    default:
      return 'Meal saved to diary';
  }
}

export function isFoodDiaryAction(raw: Record<string, unknown> | undefined): boolean {
  if (!raw) return false;
  return Boolean(
    raw.log_meal ||
      raw.apply_macro_day_total ||
      raw.clear_day_meals ||
      (raw.update_day_fiber_g != null && Number.isFinite(Number(raw.update_day_fiber_g)))
  );
}

export function foodLogKindFromMetadata(actions: string[]): FoodLogKind | null {
  if (actions.includes('macro_day_total')) return 'day_total';
  if (actions.includes('log_meal')) return 'meal';
  if (actions.includes('clear_day_meals')) return 'clear';
  return null;
}
