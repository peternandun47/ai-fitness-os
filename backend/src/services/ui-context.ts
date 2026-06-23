import { query } from '../db/client';
import { getTodayState } from './ledger';
import { buildRecommendationInputFromState } from './wearable-coaching';
import { buildDailyRecommendation } from './recommendation-engine';

export const WHOOP_SCALES = {
  recoveryMax: 100,
  strainMax: 21,
  sleepMax: 100,
};

export interface ChatMessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  intentType?: string;
  metadata?: unknown;
}

/** @deprecated Use buildCoachChatContextForLlm for coaching prompts. */
export function formatRecentChatForLlm(messages: ChatMessageRow[], maxTurns = 8): string {
  const slice = messages.slice(-maxTurns * 2);
  if (!slice.length) return 'No prior chat in this session.';
  return slice
    .map((m) => `${m.role === 'user' ? 'User' : 'Coach'}: ${m.content.slice(0, 500)}`)
    .join('\n');
}

export async function getChatHistory(userId: string, limit = 50): Promise<ChatMessageRow[]> {
  const rows = await query<{
    id: string;
    role: string;
    content: string;
    created_at: string;
    metadata_json: unknown;
  }>(
    `SELECT id, role, content, created_at, metadata_json FROM chat_messages
     WHERE user_id = $1 ORDER BY created_at ASC LIMIT $2`,
    [userId, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role as 'user' | 'assistant',
    content: r.content,
    createdAt: r.created_at,
    metadata: r.metadata_json ?? undefined,
    intentType:
      r.role === 'assistant' ? intentFromMetadata(r.metadata_json) : undefined,
  }));
}

function intentFromMetadata(meta: unknown): string | undefined {
  if (!meta || typeof meta !== 'object') return undefined;
  const m = meta as Record<string, unknown>;
  const intent = m.intent;
  if (intent && typeof intent === 'object' && intent !== null && 'type' in intent) {
    return String((intent as { type: string }).type);
  }
  if (typeof intent === 'string') return intent;
  return undefined;
}

export async function buildChatSuggestions(userId: string): Promise<string[]> {
  const date = new Date().toISOString().split('T')[0];
  const state = await getTodayState(userId, date);
  const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] as string[] };
  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);
  const suggestions: string[] = [];

  if (rec.nutrition.caloriesRemaining > 0) {
    suggestions.push(`How many calories do I have left? (${rec.nutrition.caloriesRemaining} kcal)`);
  }
  if (rec.nutrition.proteinRemaining > 20) {
    suggestions.push(`How much protein is left today? (${rec.nutrition.proteinRemaining}g)`);
  }

  const sports = profile.sports ?? [];
  for (const sport of sports.slice(0, 2)) {
    suggestions.push(`Can I do ${sport.replace(/_/g, ' ')} today?`);
  }

  if (recInput.whoopRecoveryPct != null && recInput.whoopRecoveryPct < 50) {
    suggestions.push(`WHOOP recovery is ${Math.round(recInput.whoopRecoveryPct)}%. Should I train?`);
  } else if (recInput.cardio?.lastSession) {
    suggestions.push(`I did ${recInput.cardio.lastSession.sport} recently. What cardio today?`);
  } else if (rec.rules.decision === 'allowed_with_limits') {
    suggestions.push('What are my training limits today?');
  }

  if (Object.keys(state.soreness).some((k) => (state.soreness[k] ?? 0) >= 6)) {
    suggestions.push('Which activities are blocked by soreness?');
  } else if (Object.keys(state.soreness).length === 0) {
    suggestions.push('Quads are pretty sore today, about 6/10');
  }

  const day = new Date().getDay();
  if (day === 0 || day === 6) {
    suggestions.unshift('How did my week go?');
  }

  return suggestions.slice(0, 4);
}

export async function buildChatGreeting(userId: string): Promise<string | null> {
  const history = await getChatHistory(userId, 1);
  if (history.length > 0) return null;

  const date = new Date().toISOString().split('T')[0];
  const state = await getTodayState(userId, date);
  const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] as string[] };
  const recInput = await buildRecommendationInputFromState(userId, date, state, profile);
  const rec = buildDailyRecommendation(recInput);

  const parts = [
    `Recovery: ${recInput.recoveryBand}.`,
    rec.workoutRecommendation,
    `${rec.nutrition.caloriesRemaining} kcal and ${rec.nutrition.proteinRemaining}g protein remaining.`,
  ];
  if (recInput.whoopRecoveryPct != null) {
    parts.unshift(`WHOOP recovery ${Math.round(recInput.whoopRecoveryPct)}%.`);
  }
  return parts.join(' ');
}

export async function getRecentFoodExamples(userId: string, limit = 5): Promise<string[]> {
  const rows = await query<{ raw_text: string }>(
    `SELECT DISTINCT ON (LOWER(TRIM(m.raw_input_text))) m.raw_input_text as raw_text
     FROM meals m
     JOIN daily_logs dl ON dl.id = m.daily_log_id
     WHERE dl.user_id = $1 AND m.raw_input_text IS NOT NULL AND TRIM(m.raw_input_text) <> ''
     ORDER BY LOWER(TRIM(m.raw_input_text)), m.created_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  return rows.map((r) => r.raw_text).filter(Boolean);
}

export async function getRecentWorkoutExamples(userId: string, limit = 5): Promise<string[]> {
  const rows = await query<{ raw_text: string }>(
    `SELECT DISTINCT ON (LOWER(TRIM(w.raw_input_text))) w.raw_input_text as raw_text
     FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE dl.user_id = $1 AND w.raw_input_text IS NOT NULL AND TRIM(w.raw_input_text) <> ''
     ORDER BY LOWER(TRIM(w.raw_input_text)), w.started_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  return rows.map((r) => r.raw_text).filter(Boolean);
}

export function buildTimeGreeting(userName: string | null, at = new Date()): string {
  const hour = at.getHours();
  const period = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = userName?.trim().split(/\s+/)[0];
  return first ? `${period}, ${first}` : period;
}

export function weeklyCardioGoalMinutes(sports: string[]): number {
  const normalized = sports.map((s) => s.toLowerCase().replace(/\s+/g, '_'));
  if (normalized.some((s) => /run|trail|jog|marathon/.test(s))) return 300;
  if (normalized.some((s) => /ride|cycl|bike|swim/.test(s))) return 240;
  if (normalized.length > 0) return 180;
  return 120;
}
