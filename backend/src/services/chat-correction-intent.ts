import type { ChatMessageRow } from './ui-context';

export type CorrectionKind = 'fiber' | 'diary_followup';

export interface CorrectionIntent {
  kind: CorrectionKind;
  /** Parsed from this message or recent chat when available. */
  fiberG?: number;
  summary: string;
}

const CORRECTION_PHRASES = [
  'still not',
  'not updated',
  "hasn't updated",
  'hasnt updated',
  'still showing',
  'table shows',
  'shows wrong',
  'wrong number',
  'not right',
  'incorrect',
  'did not save',
  "didn't save",
  'didnt save',
  'you said you',
  'please clarify what',
  'make sure to log',
  'still not updated',
];

const FIBER_WORDS = ['fiber', 'fibre'];

/** Parse athlete-stated fiber grams from free text (day totals, corrections). */
export function parseFiberGFromText(text: string): number | null {
  const patterns = [
    /~?\s*(\d+(?:\.\d+)?)\s*(?:g|gm|grams?)\s+fib(?:er|re)/i,
    /(\d+(?:\.\d+)?)\s*(?:g|gm|grams?)?\s*(?:of\s+)?fib(?:er|re)/i,
    /fib(?:er|re)[:\s]+~?\s*(\d+(?:\.\d+)?)/i,
    /fib(?:er|re)\s+should\s+be\s+(\d+(?:\.\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 120) return Math.round(n * 10) / 10;
    }
  }
  return null;
}

function recentThreadText(chatHistory: ChatMessageRow[], extra = ''): string {
  return [...chatHistory.slice(-8), { role: 'user' as const, content: extra }]
    .map((m) => m.content)
    .join('\n');
}

function looksLikeCorrection(message: string): boolean {
  const lower = message.toLowerCase();
  return CORRECTION_PHRASES.some((p) => lower.includes(p));
}

function mentionsFiber(message: string): boolean {
  const lower = message.toLowerCase();
  return FIBER_WORDS.some((w) => lower.includes(w));
}

/**
 * Detect diary correction follow-ups from short or frustrated messages that refer to prior chat.
 * Used to route actions/both instead of dumb coach-only replies.
 */
export function inferCorrectionIntent(
  message: string,
  chatHistory: ChatMessageRow[]
): CorrectionIntent | null {
  const lower = message.toLowerCase().trim();
  const isFollowUp = chatHistory.length > 0;
  const thread = recentThreadText(chatHistory, message).toLowerCase();
  const threadMentionsFiber = FIBER_WORDS.some((w) => thread.includes(w));
  const msgMentionsFiber = mentionsFiber(message);
  const mismatchLanguage = /table|wrong|see \d|shows|not updated|buddy/i.test(message);

  // Never treat an initial day-total paste as a correction — only follow-ups.
  if (
    isFollowUp &&
    msgMentionsFiber &&
    (looksLikeCorrection(message) || mismatchLanguage)
  ) {
    const fiberG = parseFiberGFromText(message) ?? parseFiberGFromText(thread) ?? undefined;
    return {
      kind: 'fiber',
      fiberG,
      summary: fiberG != null ? `fiber should be ${fiberG}g` : 'fiber count wrong in diary vs what athlete logged',
    };
  }

  // Colloquial short follow-up ("the fiber buddy") when thread already discussed fiber.
  if (isFollowUp && lower.length <= 48 && threadMentionsFiber && /buddy|fix|update|wrong|still|table/.test(lower)) {
    const fiberG = parseFiberGFromText(thread) ?? undefined;
    return {
      kind: 'fiber',
      fiberG,
      summary: fiberG != null ? `fiber follow-up (${fiberG}g)` : 'fiber follow-up from prior turn',
    };
  }

  if (looksLikeCorrection(message) && isFollowUp && /fiber|protein|macro|diary|logged|kcal|calories/.test(thread)) {
    return {
      kind: 'diary_followup',
      summary: 'athlete says a prior diary update did not stick',
    };
  }

  return null;
}

export function correctionContextPrefix(intent: CorrectionIntent): string {
  const valueLine = intent.fiberG != null ? ` Expected value from thread: ${intent.fiberG}g fiber.` : '';
  return [
    '## Correction follow-up (read recent chat)',
    `${intent.summary}.${valueLine}`,
    'The athlete is continuing a prior turn — do not ask them to repeat the full day log or give unrelated macro praise.',
  ].join(' ');
}
