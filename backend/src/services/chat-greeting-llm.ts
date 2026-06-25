import { CHAT_GREETING_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { CHAT_GREETING_SYSTEM_PROMPT } from '../prompts';
import { buildAthleteContext, formatAthleteContextCompact } from './athlete-context';
import { formatMemoryForLlm, loadCoachMemory } from './coach-memory';
import { isLlmConfigured, llmFastModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { getChatHistory, buildChatGreetingFallback, buildTimeGreeting } from './ui-context';
import { getTodayState } from './ledger';
import { queryOne } from '../db/client';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const greetingCache = new Map<string, { greeting: string; at: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

/** LLM-generated first-open greeting — cached per user/day. */
export async function generateChatGreeting(
  userId: string,
  date: string,
  opts?: { fast?: boolean }
): Promise<string | null> {
  const history = await getChatHistory(userId, 1, { excludeProfile: true });
  if (history.length > 0) return null;

  const cacheKey = `${userId}:${date}`;
  const cached = greetingCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.greeting;
  }

  if (!isLlmConfigured() || opts?.fast) {
    const fallback = await buildChatGreetingFallback(userId);
    if (fallback) greetingCache.set(cacheKey, { greeting: fallback, at: Date.now() });
    return fallback;
  }

  try {
    const [state, goal, coachMemory, user] = await Promise.all([
      getTodayState(userId, date),
      queryOne<{ phase_type: string; primary_goal_notes: string }>(
        'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
        [userId]
      ),
      loadCoachMemory(userId),
      queryOne<{ name: string | null }>('SELECT name FROM users WHERE id = $1', [userId]),
    ]);

    const athleteCtx = await buildAthleteContext(userId, date, {
      requestType: 'chat_greeting',
      memoryContext: formatMemoryForLlm(coachMemory),
      profile: {
        phase: (goal?.phase_type as 'recomp') ?? 'recomp',
        goalNotes: goal?.primary_goal_notes ?? 'Body recomposition',
        constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
      },
      preloadedState: state,
    });

    const timeGreeting = buildTimeGreeting(user?.name ?? null, new Date(date + 'T12:00:00'));
    const context = formatAthleteContextCompact(athleteCtx);

    const response = await openai.chat.completions.create({
      model: llmFastModel(),
      messages: [
        { role: 'system', content: CHAT_GREETING_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Time greeting: ${timeGreeting}\n\nAthlete context:\n${context}\n\nWrite the opening coach message.`,
        },
      ],
      response_format: jsonSchemaResponseFormat(CHAT_GREETING_SCHEMA, 'chat-greeting'),
    });

    const raw = JSON.parse(response.choices[0]?.message?.content || '{}');
    const greeting = typeof raw.greeting === 'string' ? raw.greeting.trim() : '';
    if (!greeting) return buildChatGreetingFallback(userId);

    greetingCache.set(cacheKey, { greeting, at: Date.now() });
    return greeting;
  } catch (err) {
    logLlmError('chat-greeting', err);
    return buildChatGreetingFallback(userId);
  }
}

export function invalidateChatGreetingCache(userId: string) {
  for (const key of greetingCache.keys()) {
    if (key.startsWith(`${userId}:`)) greetingCache.delete(key);
  }
}
