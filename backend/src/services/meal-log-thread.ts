import type { ChatMessageRow } from './ui-context';
import type { LogMealPayload, MealType } from '@ai-fitness-os/shared';

const MEAL_TYPE_RE = /\b(breakfast|lunch|dinner|snack)\b/i;
const CLARIFY_COACH_RE =
  /before i save|how (big|many|much)|what size|portion|tikki|grams? each|specific foods/i;
const FOOD_LOG_RE =
  /\b(ate|had|took|log|logged|lunch|dinner|breakfast|snack|grams?|g\b|\d+\s*g|kcal|calories|chicken|fish|rice|roti|tikki|paratha|dal|paneer|eggs?)\b/i;

function assistantMeta(m: ChatMessageRow): Record<string, unknown> | undefined {
  return m.metadata && typeof m.metadata === 'object' ? (m.metadata as Record<string, unknown>) : undefined;
}

function actionsIncludeLogMeal(meta: Record<string, unknown> | undefined): boolean {
  const actions = meta?.actions;
  return Array.isArray(actions) && (actions as string[]).includes('log_meal');
}

/** Coach asked to clarify a meal but nothing was saved yet in this thread. */
export function isMealClarificationPending(chatHistory: ChatMessageRow[]): boolean {
  const recent = chatHistory.slice(-8);
  for (let i = recent.length - 1; i >= 0; i--) {
    const m = recent[i];
    if (m.role !== 'assistant') continue;
    const meta = assistantMeta(m);
    if (actionsIncludeLogMeal(meta)) return false;
    if (meta?.mealClarification === true) return true;
    if (CLARIFY_COACH_RE.test(m.content)) return true;
  }
  return false;
}

export function looksLikeMealLogMessage(text: string): boolean {
  const t = text.trim();
  if (t.length < 8) return false;
  return FOOD_LOG_RE.test(t);
}

/** Merge user lines from a pending meal-log thread for estimation. */
export function composeMealLogThreadText(chatHistory: ChatMessageRow[], currentMessage: string): string {
  const lines: string[] = [];
  const recent = chatHistory.slice(-10);
  const pending = isMealClarificationPending(chatHistory);

  if (pending) {
    for (const m of recent) {
      if (m.role === 'user') {
        const line = m.content.trim();
        if (line) lines.push(line);
      }
    }
  } else {
    for (let i = recent.length - 1; i >= 0; i--) {
      const m = recent[i];
      if (m.role === 'user' && looksLikeMealLogMessage(m.content)) {
        lines.unshift(m.content.trim());
        break;
      }
    }
  }

  const cur = currentMessage.trim();
  if (cur && lines[lines.length - 1] !== cur) lines.push(cur);
  return lines.filter(Boolean).join('\n');
}

export function inferMealTypeFromThread(chatHistory: ChatMessageRow[], currentMessage: string): MealType | null {
  const blob = `${composeMealLogThreadText(chatHistory, currentMessage)} ${chatHistory
    .slice(-6)
    .map((m) => m.content)
    .join(' ')}`;
  const m = blob.match(MEAL_TYPE_RE);
  if (!m) return null;
  const t = m[1].toLowerCase();
  if (t === 'breakfast' || t === 'lunch' || t === 'dinner' || t === 'snack') return t;
  return null;
}

export interface MealLogFollowUpIntent {
  summary: string;
  threadText: string;
  mealType: MealType | null;
}

/** Short answers continuing a meal clarification — force log with full thread context. */
export function inferMealLogFollowUp(
  message: string,
  chatHistory: ChatMessageRow[]
): MealLogFollowUpIntent | null {
  if (!chatHistory.length) return null;
  if (!isMealClarificationPending(chatHistory)) return null;

  const threadText = composeMealLogThreadText(chatHistory, message);
  if (!threadText.trim()) return null;

  return {
    summary: 'Athlete is answering meal portion questions — log the full meal from the thread now.',
    threadText,
    mealType: inferMealTypeFromThread(chatHistory, message),
  };
}

export function mealLogFollowUpContextPrefix(intent: MealLogFollowUpIntent): string {
  return [
    '## Meal log follow-up (read recent chat)',
    intent.summary,
    'Set log_meal using the combined meal below. Do NOT ask more clarification questions.',
    `Combined meal:\n${intent.threadText}`,
  ].join('\n');
}

/** Stub payload when action LLM omitted log_meal on a follow-up turn. */
export function stubMealPayloadFromThread(
  threadText: string,
  mealType: MealType | null
): LogMealPayload {
  return {
    description: threadText,
    meal_type: mealType,
    calories_kcal: 100,
    protein_g: 10,
    carbs_g: null,
    fat_g: null,
    confidence: 0.5,
  };
}

const DUPLICATE_RE =
  /\bduplicat\w*|logged (it )?twice|log(?:ged)? twice|twice|double(?:d)? entry|two (?:dinners|lunches|breakfasts|snacks)|repeat(?:ed)?\b/i;

export interface DuplicateMealIntent {
  mealType: MealType;
  summary: string;
}

/** Athlete says a meal was saved more than once. */
export function inferDuplicateMealIntent(
  message: string,
  chatHistory: ChatMessageRow[]
): DuplicateMealIntent | null {
  const lower = message.toLowerCase().trim();
  if (!DUPLICATE_RE.test(lower)) return null;

  const thread = [...chatHistory.slice(-8), { role: 'user' as const, content: message }]
    .map((m) => m.content.toLowerCase())
    .join(' ');
  const blob = `${lower} ${thread}`;
  if (!/(meal|dinner|lunch|breakfast|snack|diary|food|log)/i.test(blob)) return null;

  let mealType: MealType = 'dinner';
  if (/\blunch\b/.test(lower)) mealType = 'lunch';
  else if (/\bbreakfast\b/.test(lower)) mealType = 'breakfast';
  else if (/\bsnack\b/.test(lower)) mealType = 'snack';
  else if (/\bdinner\b/.test(lower)) mealType = 'dinner';
  else if (/\blunch\b/.test(thread)) mealType = 'lunch';
  else if (/\bbreakfast\b/.test(thread)) mealType = 'breakfast';
  else if (/\bsnack\b/.test(thread)) mealType = 'snack';

  return {
    mealType,
    summary: `Remove duplicate ${mealType} entries — athlete says it was logged more than once.`,
  };
}

export function duplicateMealContextPrefix(intent: DuplicateMealIntent): string {
  return [
    '## Duplicate meal fix (execute now)',
    intent.summary,
    `Set dedupe_meal_type to "${intent.mealType}". Do not only acknowledge — the diary must be updated.`,
  ].join(' ');
}
