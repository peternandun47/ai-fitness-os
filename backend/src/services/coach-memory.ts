import { query, queryOne } from '../db/client';
import { getOrCreateDailyLog } from './ledger';

export type MemoryStore =
  | 'rolling_summary'
  | 'goal_notes'
  | 'preference'
  | 'weekly_carry_forward'
  | 'open_loop'
  | 'daily_note'
  | 'illness_flag';

export interface MemoryUpdate {
  store: MemoryStore;
  action: 'set' | 'append' | 'resolve';
  key: string | null;
  value: string;
}

export interface CoachMemorySnapshot {
  rollingSummary: string | null;
  preferences: Array<{ key: string; value: string; updatedAt?: string }>;
  carryForward: string[];
  openLoops: string[];
  lastWeekStart: string | null;
  lastWeeklySummary: string | null;
}

const MAX_ROLLING = 1200;
const MAX_GOAL_NOTES = 2000;
const MAX_CARRY = 8;
const MAX_OPEN_LOOPS = 10;

async function ensureCoachMemory(userId: string) {
  await query(
    `INSERT INTO coach_user_memory (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
}

export async function loadCoachMemory(userId: string): Promise<CoachMemorySnapshot> {
  await ensureCoachMemory(userId);

  const [user, mem, lastReview] = await Promise.all([
    queryOne<{ user_state_summary: string | null }>(
      'SELECT user_state_summary FROM users WHERE id = $1',
      [userId]
    ),
    queryOne<{ preferences_json: unknown; weekly_thread_json: unknown }>(
      'SELECT preferences_json, weekly_thread_json FROM coach_user_memory WHERE user_id = $1',
      [userId]
    ),
    queryOne<{ summary_text: string; week_start_date: string }>(
      `SELECT summary_text, week_start_date FROM weekly_reviews
       WHERE user_id = $1 ORDER BY week_start_date DESC LIMIT 1`,
      [userId]
    ),
  ]);

  const thread = (mem?.weekly_thread_json ?? {}) as {
    carryForward?: string[];
    openLoops?: string[];
    lastWeekStart?: string | null;
  };

  const prefsRaw = mem?.preferences_json;
  const preferences = Array.isArray(prefsRaw)
    ? prefsRaw.filter((p): p is { key: string; value: string } => Boolean(p && typeof p === 'object' && 'key' in p && 'value' in p))
    : [];

  return {
    rollingSummary: user?.user_state_summary ?? null,
    preferences,
    carryForward: thread.carryForward ?? [],
    openLoops: thread.openLoops ?? [],
    lastWeekStart: thread.lastWeekStart ?? null,
    lastWeeklySummary: lastReview?.summary_text ?? null,
  };
}

/** One-line memory for Today UI (carry-forward > open loop > weekly summary). */
export function pickDisplayMemoryLine(memory: CoachMemorySnapshot): string | null {
  if (memory.carryForward[0]) return memory.carryForward[0];
  if (memory.openLoops[0]) return memory.openLoops[0];
  if (memory.lastWeeklySummary) return memory.lastWeeklySummary.slice(0, 140);
  if (memory.rollingSummary) return memory.rollingSummary.slice(0, 140);
  return null;
}

export function formatMemoryForLlm(memory: CoachMemorySnapshot): string {
  const lines: string[] = [];

  if (memory.rollingSummary) {
    lines.push('Rolling summary (your maintained picture of this athlete):');
    lines.push(memory.rollingSummary);
  } else {
    lines.push('Rolling summary: not set yet — build from chat over time.');
  }

  if (memory.preferences.length) {
    lines.push('', 'Preferences:');
    for (const p of memory.preferences) lines.push(`  - ${p.key}: ${p.value}`);
  }

  if (memory.carryForward.length) {
    lines.push('', 'Carry forward from last week(s):');
    for (const c of memory.carryForward) lines.push(`  - ${c}`);
  }

  if (memory.openLoops.length) {
    lines.push('', 'Open loops (follow up when relevant):');
    for (const o of memory.openLoops) lines.push(`  - ${o}`);
  }

  if (memory.lastWeeklySummary) {
    lines.push('', `Last weekly review (${memory.lastWeekStart ?? 'recent'}):`);
    lines.push(memory.lastWeeklySummary);
  }

  lines.push(
    '',
    'Memory stores you may update via memory_updates:',
    '  rolling_summary — 2–4 sentence athlete state (set)',
    '  goal_notes — long-term goal context (append)',
    '  preference — key/value habits e.g. training_time:morning (set)',
    '  weekly_carry_forward — focus for next week (append, max 8)',
    '  open_loop — unresolved item to revisit (append/resolve)',
    '  daily_note — today-specific note in daily log (append)',
    '  illness_flag — set key "true" or "false" if user reports illness'
  );

  return lines.join('\n');
}

export async function applyMemoryUpdates(
  userId: string,
  updates: MemoryUpdate[],
  logDate: string
): Promise<string[]> {
  if (!updates.length) return [];
  await ensureCoachMemory(userId);

  const applied: string[] = [];
  const mem = await loadCoachMemory(userId);
  let rolling = mem.rollingSummary ?? '';
  let carryForward = [...mem.carryForward];
  let openLoops = [...mem.openLoops];
  let preferences = [...mem.preferences];

  for (const u of updates) {
    const val = u.value.trim();
    if (!val && u.store !== 'illness_flag') continue;

    switch (u.store) {
      case 'rolling_summary': {
        rolling = u.action === 'append' ? `${rolling} ${val}`.trim() : val;
        rolling = rolling.slice(0, MAX_ROLLING);
        await query('UPDATE users SET user_state_summary = $1, updated_at = NOW() WHERE id = $2', [rolling, userId]);
        applied.push('Updated rolling summary');
        break;
      }
      case 'goal_notes': {
        const row = await queryOne<{ id: string; primary_goal_notes: string | null }>(
          'SELECT id, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
          [userId]
        );
        if (row) {
          const next = u.action === 'append'
            ? `${row.primary_goal_notes ?? ''}\n${val}`.trim().slice(0, MAX_GOAL_NOTES)
            : val.slice(0, MAX_GOAL_NOTES);
          await query('UPDATE goals_phases SET primary_goal_notes = $1, updated_at = NOW() WHERE id = $2', [next, row.id]);
          applied.push('Updated goal notes');
        }
        break;
      }
      case 'preference': {
        if (!u.key) break;
        const idx = preferences.findIndex((p) => p.key === u.key);
        const entry = { key: u.key, value: val, updatedAt: new Date().toISOString() };
        if (idx >= 0) preferences[idx] = entry;
        else preferences.push(entry);
        preferences = preferences.slice(-20);
        applied.push(`Preference: ${u.key}`);
        break;
      }
      case 'weekly_carry_forward': {
        if (u.action === 'append' && !carryForward.includes(val)) {
          carryForward = [...carryForward, val].slice(-MAX_CARRY);
          applied.push('Added weekly carry-forward');
        }
        break;
      }
      case 'open_loop': {
        if (u.action === 'resolve' && u.key) {
          const key = u.key;
          openLoops = openLoops.filter((o) => o !== key && !o.startsWith(key));
          applied.push(`Resolved loop: ${u.key}`);
        } else if (u.action === 'append' && !openLoops.includes(val)) {
          openLoops = [...openLoops, val].slice(-MAX_OPEN_LOOPS);
          applied.push('Added open loop');
        }
        break;
      }
      case 'daily_note': {
        const dailyLog = await getOrCreateDailyLog(userId, logDate);
        const existing = await queryOne<{ notes: string | null }>('SELECT notes FROM daily_logs WHERE id = $1', [
          dailyLog.id,
        ]);
        const notes = u.action === 'append'
          ? `${existing?.notes ?? ''}\n${val}`.trim()
          : val;
        await query('UPDATE daily_logs SET notes = $1, updated_at = NOW() WHERE id = $2', [notes, dailyLog.id]);
        applied.push('Updated daily note');
        break;
      }
      case 'illness_flag': {
        const dailyLog = await getOrCreateDailyLog(userId, logDate);
        const flag = val.toLowerCase() === 'true' || val.toLowerCase() === 'yes';
        await query('UPDATE daily_logs SET illness_flag = $1, updated_at = NOW() WHERE id = $2', [flag, dailyLog.id]);
        applied.push(flag ? 'Marked illness today' : 'Cleared illness flag');
        break;
      }
      default:
        break;
    }
  }

  await query(
    `UPDATE coach_user_memory SET preferences_json = $1, weekly_thread_json = $2, updated_at = NOW() WHERE user_id = $3`,
    [
      JSON.stringify(preferences),
      JSON.stringify({
        carryForward,
        openLoops,
        lastWeekStart: mem.lastWeekStart,
      }),
      userId,
    ]
  );

  return applied;
}

/** After weekly review, merge narrative into thread for chat continuity. */
export async function syncWeeklyThreadFromReview(
  userId: string,
  weekStartDate: string,
  narrative: { summary: string; wins: string[]; leaks: string[]; adjustment: string; proposedCalorieChange: number }
) {
  await ensureCoachMemory(userId);
  const mem = await loadCoachMemory(userId);

  const carryForward: string[] = [];
  if (narrative.proposedCalorieChange !== 0) {
    carryForward.push(
      `Calorie target ${narrative.proposedCalorieChange > 0 ? '+' : ''}${narrative.proposedCalorieChange} kcal (${narrative.adjustment})`
    );
  }
  if (narrative.leaks[0]) carryForward.push(`Fix: ${narrative.leaks[0]}`);
  if (narrative.wins[0]) carryForward.push(`Keep: ${narrative.wins[0]}`);

  await query(
    `UPDATE coach_user_memory SET weekly_thread_json = $1, updated_at = NOW() WHERE user_id = $2`,
    [
      JSON.stringify({
        carryForward: [...carryForward, ...mem.carryForward].slice(0, MAX_CARRY),
        openLoops: mem.openLoops,
        lastWeekStart: weekStartDate,
      }),
      userId,
    ]
  );

  const rollingAppend = `Week of ${weekStartDate}: ${narrative.summary}`.slice(0, MAX_ROLLING);
  await query(
    `UPDATE users SET user_state_summary = $1, updated_at = NOW() WHERE id = $2`,
    [rollingAppend, userId]
  );
}

/** Lightweight note after log-only chat turns (no LLM). */
export async function recordLogTurnMemory(userId: string, userMsg: string, assistantMsg: string) {
  const snippet = `Last log: user said "${userMsg.slice(0, 80)}" → ${assistantMsg.slice(0, 120)}`;
  const mem = await loadCoachMemory(userId);
  const rolling = mem.rollingSummary
    ? `${mem.rollingSummary}\n${snippet}`.slice(-MAX_ROLLING)
    : snippet;
  await query('UPDATE users SET user_state_summary = $1, updated_at = NOW() WHERE id = $2', [rolling, userId]);
}
