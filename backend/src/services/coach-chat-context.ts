import type { ChatMessageRow } from './ui-context';

const LOG_INTENTS = new Set(['food_log', 'workout_log', 'soreness_log']);

export interface CoachChatContextConfig {
  /** Messages to load from DB (recent-first window). */
  fetchLimit: number;
  /** Full recent turns always included (logs compressed). */
  recentTurns: number;
  /** Max earlier coaching turns to include beyond the recent window. */
  coachingTurnBudget: number;
  /** Soft cap on formatted context size. */
  charBudget: number;
}

export function getCoachChatContextConfig(): CoachChatContextConfig {
  return {
    fetchLimit: envInt('COACH_CHAT_FETCH_LIMIT', 100),
    recentTurns: envInt('COACH_CHAT_RECENT_TURNS', 5),
    coachingTurnBudget: envInt('COACH_CHAT_COACHING_TURNS', 14),
    charBudget: envInt('COACH_CHAT_CHAR_BUDGET', 9000),
  };
}

interface ChatTurn {
  user: ChatMessageRow;
  assistant?: ChatMessageRow;
  intentType: string;
  isLog: boolean;
}

/**
 * Builds chat context for the coach LLM: recent continuity + selected coaching history,
 * while collapsing repetitive log confirmations so token budget goes to decisions that matter.
 */
export function buildCoachChatContextForLlm(
  messages: ChatMessageRow[],
  config: CoachChatContextConfig = getCoachChatContextConfig()
): string {
  const turns = pairChatTurns(messages);
  if (!turns.length) return 'No prior chat in this session.';

  const recentCount = Math.min(config.recentTurns, turns.length);
  const tail = turns.slice(-recentCount);
  const earlier = turns.slice(0, -recentCount);

  const selectedEarlier = selectCoachingTurns(earlier, config.coachingTurnBudget);
  const skippedLogs = countLogTurns(earlier.filter((t) => t.isLog));
  const coachingInEarlier = earlier.filter((t) => !t.isLog);
  const droppedCoaching = coachingInEarlier.length - selectedEarlier.length;

  const sections: string[] = [];

  if (selectedEarlier.length) {
    sections.push(
      '## Earlier coaching (selected for continuity)',
      ...formatTurnBlock(selectedEarlier, { compressLogs: false })
    );
  }

  if (skippedLogs.total > 0) {
    sections.push(formatLogDigest(skippedLogs));
  }

  if (tail.length) {
    sections.push(
      '## Recent conversation',
      ...formatTurnBlock(tail, { compressLogs: true })
    );
  }

  let text = sections.join('\n').trim();
  if (text.length > config.charBudget) {
    text = trimToCharBudget(text, config.charBudget);
  }

  if (droppedCoaching > 0) {
    text += `\n\n(${droppedCoaching} older coaching exchange${droppedCoaching > 1 ? 's' : ''} omitted — durable context is in athlete memory.)`;
  }

  return text;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function pairChatTurns(messages: ChatMessageRow[]): ChatTurn[] {
  const turns: ChatTurn[] = [];

  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role !== 'user') continue;

    const user = messages[i];
    const assistant = messages[i + 1]?.role === 'assistant' ? messages[i + 1] : undefined;
    const intentType =
      assistant?.intentType ?? intentFromMetadata(assistant?.metadata) ?? 'chat';
    const isLog = LOG_INTENTS.has(intentType);

    turns.push({ user, assistant, intentType, isLog });
    if (assistant) i++;
  }

  return turns;
}

function selectCoachingTurns(turns: ChatTurn[], budget: number): ChatTurn[] {
  const coaching = turns.filter((t) => !t.isLog);
  if (coaching.length <= budget) return coaching;
  return coaching.slice(-budget);
}

function countLogTurns(turns: ChatTurn[]) {
  const counts = { food_log: 0, workout_log: 0, soreness_log: 0, total: 0 };
  for (const t of turns) {
    if (!t.isLog) continue;
    counts.total++;
    if (t.intentType in counts) {
      counts[t.intentType as keyof typeof counts]++;
    }
  }
  return counts;
}

function formatLogDigest(counts: ReturnType<typeof countLogTurns>): string {
  const parts: string[] = [];
  if (counts.food_log) parts.push(`${counts.food_log} meal${counts.food_log > 1 ? 's' : ''}`);
  if (counts.workout_log) parts.push(`${counts.workout_log} workout${counts.workout_log > 1 ? 's' : ''}`);
  if (counts.soreness_log) parts.push(`${counts.soreness_log} soreness update${counts.soreness_log > 1 ? 's' : ''}`);
  if (!parts.length) return '';
  return `(Between earlier coaching and recent chat: logged ${parts.join(', ')} — details in today's ledger.)`;
}

function formatTurnBlock(turns: ChatTurn[], opts: { compressLogs: boolean }): string[] {
  const lines: string[] = [];
  for (const turn of turns) {
    lines.push(formatTurn(turn, opts.compressLogs));
  }
  return lines;
}

function formatTurn(turn: ChatTurn, compressLogs: boolean): string {
  const userLine = `User: ${truncate(turn.user.content, turn.isLog && compressLogs ? 140 : 400)}`;

  if (!turn.assistant) return userLine;

  if (turn.isLog && compressLogs) {
    const summary = summarizeLogReply(turn.assistant.content, turn.intentType);
    return `${userLine}\nCoach: ${summary}`;
  }

  return `${userLine}\nCoach: ${truncate(turn.assistant.content, 700)}`;
}

function summarizeLogReply(content: string, intentType: string): string {
  const firstLine = content.split('\n')[0]?.trim() ?? content;
  if (firstLine.length <= 160) return firstLine;
  const label =
    intentType === 'food_log' ? 'Logged meal' : intentType === 'workout_log' ? 'Logged workout' : 'Logged soreness';
  return `${label} (${firstLine.slice(0, 100)}…)`;
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function trimToCharBudget(text: string, budget: number): string {
  if (text.length <= budget) return text;
  const marker = '\n…(chat context trimmed to fit token budget; athlete memory has week-over-week continuity.)';
  return text.slice(0, budget - marker.length) + marker;
}

export function intentFromMetadata(meta: unknown): string | undefined {
  if (!meta || typeof meta !== 'object') return undefined;
  const m = meta as Record<string, unknown>;

  const actions = m.actions;
  if (Array.isArray(actions)) {
    if (actions.includes('log_meal') || actions.includes('macro_day_total') || actions.includes('clear_day_meals')) {
      return 'food_log';
    }
    if (actions.includes('log_workout')) return 'workout_log';
    if (actions.includes('log_soreness')) return 'soreness_log';
    if (actions.includes('weekly_review_approve')) return 'weekly_review_approve';
    if (actions.includes('weekly_review')) return 'weekly_review';
    if (actions.includes('injury_update')) return 'injury_update';
  }

  const intent = m.intent;
  if (intent && typeof intent === 'object' && intent !== null && 'type' in intent) {
    return String((intent as { type: string }).type);
  }
  if (typeof intent === 'string') return intent;
  return undefined;
}
