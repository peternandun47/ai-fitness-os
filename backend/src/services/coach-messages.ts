import type OpenAI from 'openai';
import type { ChatMessageRow } from './ui-context';

const MAX_HISTORY_MESSAGES = 14;
const MAX_MESSAGE_CHARS = 1200;

/** Build multi-turn messages so the coach continues the conversation naturally. */
export function buildCoachApiMessages(
  systemPrompt: string,
  contextBlock: string,
  chatHistory: ChatMessageRow[] | undefined,
  userQuery: string
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'system',
      content: `Athlete context for this turn (cite numbers from here only):\n\n${contextBlock}`,
    },
  ];

  const history = chatHistory ?? [];
  const prior = history.length > 0 && history[history.length - 1].role === 'user' ? history.slice(0, -1) : history;

  for (const msg of prior.slice(-MAX_HISTORY_MESSAGES)) {
    messages.push({
      role: msg.role,
      content: msg.content.slice(0, MAX_MESSAGE_CHARS),
    });
  }

  messages.push({
    role: 'user',
    content: userQuery,
  });

  return messages;
}
