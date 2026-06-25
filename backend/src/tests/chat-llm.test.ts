import { describe, expect, it } from 'vitest';
import { mergeChatLlmOutputs, mergeMemoryUpdateArrays } from '../services/chat-llm';

describe('mergeChatLlmOutputs', () => {
  it('uses coach message when plan is both', () => {
    const merged = mergeChatLlmOutputs({
      plan: 'both',
      coach: { coach_message: 'Eat more protein tonight.', memory_updates: [{ store: 'rolling_summary', action: 'set', key: null, value: 'Cut phase' }] },
      action: { coach_message: '', log_meal: null, clear_day_meals: false },
    });
    expect(merged.coach_message).toBe('Eat more protein tonight.');
    expect(merged.memory_updates).toHaveLength(1);
  });

  it('uses action acknowledgment when plan is actions only', () => {
    const merged = mergeChatLlmOutputs({
      plan: 'actions',
      action: { coach_message: 'Logged lunch.', log_meal: { description: 'chicken' } },
    });
    expect(merged.coach_message).toBe('Logged lunch.');
  });
});

describe('mergeMemoryUpdateArrays', () => {
  it('dedupes identical updates from parallel extractors', () => {
    const update = { store: 'preference', action: 'set', key: 'schedule', value: 'mornings only' };
    const merged = mergeMemoryUpdateArrays([update], [update], []);
    expect(merged).toHaveLength(1);
  });

  it('keeps distinct updates', () => {
    const merged = mergeMemoryUpdateArrays(
      [{ store: 'preference', action: 'set', key: 'schedule', value: 'mornings only' }],
      [{ store: 'open_loop', action: 'append', key: null, value: 'check wrist next week' }]
    );
    expect(merged).toHaveLength(2);
  });
});
