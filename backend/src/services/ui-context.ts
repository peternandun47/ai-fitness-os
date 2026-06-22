import { MUSCLE_GROUPS, ACTIVITY_RISK_MAP } from '@ai-fitness-os/shared';
import { query } from '../db/client';
import { getTodayState } from './ledger';
import { buildRecommendationInputFromState, getWearableCoachingSnapshot } from './wearable-coaching';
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
}

export async function getChatHistory(userId: string, limit = 50): Promise<ChatMessageRow[]> {
  const rows = await query<{ id: string; role: string; content: string; created_at: string }>(
    `SELECT id, role, content, created_at FROM chat_messages
     WHERE user_id = $1 ORDER BY created_at ASC LIMIT $2`,
    [userId, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role as 'user' | 'assistant',
    content: r.content,
    createdAt: r.created_at,
  }));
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

export function musclesForSports(sports: string[]): string[] {
  const set = new Set<string>();
  for (const sport of sports) {
    const info = ACTIVITY_RISK_MAP[sport.toLowerCase()];
    if (info) info.muscles.forEach((m) => set.add(m));
  }
  if (set.size === 0) return [...MUSCLE_GROUPS];
  for (const m of ['chest', 'back', 'shoulders', 'core']) set.add(m);
  return [...set].sort();
}

export async function getRecoveryCheckin(userId: string) {
  const date = new Date().toISOString().split('T')[0];
  const state = await getTodayState(userId, date);
  const profile = state.profile as { sports?: string[] } | null;
  const sports = profile?.sports ?? [];
  const muscles = musclesForSports(sports);
  const snapshot = await getWearableCoachingSnapshot(userId, date);
  const wearable = snapshot.today;
  const recInput = await buildRecommendationInputFromState(
    userId,
    date,
    state,
    state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] }
  );

  return {
    muscles,
    scores: state.soreness,
    recoveryBand: recInput.recoveryBand,
    wearable: snapshot.whoopConnected
      ? {
          recoveryScore: wearable?.recoveryScore != null ? Number(wearable.recoveryScore) : null,
          strainScore: wearable?.strainScore != null ? Number(wearable.strainScore) : null,
          sleepScore: wearable?.sleepScore != null ? Number(wearable.sleepScore) : null,
          hrvMs: wearable?.hrvMs != null ? Number(wearable.hrvMs) : null,
          restingHr: wearable?.restingHr != null ? Number(wearable.restingHr) : null,
          lastSyncAt: snapshot.lastSyncAt,
        }
      : null,
    whoopScales: WHOOP_SCALES,
  };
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
