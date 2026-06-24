/** Display helpers for meal text — no intent detection. */

import {
  squishWhitespace,
  stripMarkdownBold,
  stripMarkdownHeaders,
} from '@ai-fitness-os/shared';

export function summarizeMealItems(displayNames: string[]): string {
  const unique = [...new Set(displayNames.map((n) => n.trim()).filter(Boolean))];
  if (!unique.length) return 'Logged meal';
  if (unique.length <= 4) return unique.join(', ');
  return `${unique.slice(0, 3).join(', ')} +${unique.length - 3} more`;
}

export function formatMealSummary(
  rawInput: string | null | undefined,
  itemDisplayNames: string[] = []
): string {
  const fromItems = summarizeMealItems(itemDisplayNames);
  if (fromItems !== 'Logged meal') return fromItems;

  const raw = rawInput?.trim();
  if (!raw) return 'Logged meal';

  const oneLine = squishWhitespace(stripMarkdownHeaders(stripMarkdownBold(raw)));

  if (!oneLine) return 'Logged meal';
  if (oneLine.length > 140) return `${oneLine.slice(0, 137)}…`;
  return oneLine;
}

/** Text persisted on meals.raw_input_text. */
export function mealInputForStorage(rawInput: string, itemDisplayNames: string[]): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return summarizeMealItems(itemDisplayNames);
  return trimmed;
}
