import { describe, expect, it } from 'vitest';
import { inferCorrectionIntent } from '../services/chat-correction-intent';
import type { ChatMessageRow } from '../services/ui-context';

function history(...pairs: [string, string][]): ChatMessageRow[] {
  return pairs.map(([role, content], i) => ({
    id: String(i),
    role: role as 'user' | 'assistant',
    content,
    createdAt: new Date().toISOString(),
  }));
}

describe('inferCorrectionIntent', () => {
  it('detects fiber correction follow-up with value from prior turn', () => {
    const chat = history(
      ['user', '~1800 kcal ~170g protein ~22g fiber today'],
      ['assistant', 'Logged your day so far at ~1850 kcal...'],
      ['user', 'i think i logged in 22 gm fiber but i see 13.8 gm in table']
    );
    const intent = inferCorrectionIntent('still not updated', chat);
    expect(intent?.kind).toBe('fiber');
    expect(intent?.fiberG).toBe(22);
  });

  it('detects colloquial fiber follow-up', () => {
    const chat = history(
      ['user', 'fiber should be 22g'],
      ['assistant', "Thanks for the update! I'll make sure to log the fiber properly."],
      ['user', 'the fiber buddy']
    );
    const intent = inferCorrectionIntent('the fiber buddy', chat);
    expect(intent?.kind).toBe('fiber');
    expect(intent?.fiberG).toBe(22);
  });

  it('returns null for unrelated coach question', () => {
    const intent = inferCorrectionIntent('what should I train today?', []);
    expect(intent).toBeNull();
  });

  it('returns null for initial day-total paste with fiber', () => {
    const intent = inferCorrectionIntent(
      "~1800–1900 kcal ~170 g protein ~22 g fiber Today's day",
      []
    );
    expect(intent).toBeNull();
  });

  it('parses ~22 g fiber from day-total paste', async () => {
    const { parseFiberGFromText } = await import('../services/chat-correction-intent');
    expect(parseFiberGFromText('~78–85 g fat ~22 g fiber Today')).toBe(22);
  });
});
