import { CHAT_INTENT_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { classifyIntent, looksLikeOpenChat } from './context-packet';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export type ChatIntentType =
  | 'food_log'
  | 'workout_log'
  | 'soreness_log'
  | 'nutrition_status'
  | 'activity_clearance'
  | 'injury_update'
  | 'weekly_review'
  | 'weekly_review_approve'
  | 'meal_rescue'
  | 'daily_plan'
  | 'open_chat';

export interface ResolvedChatIntent {
  type: ChatIntentType;
  activity?: string;
  source: 'llm' | 'rules';
}

const INTENT_ROUTER_PROMPT = `You route fitness-coach chat messages to the correct handler.
Users speak naturally — never require specific keywords.

Choose exactly one intent:

food_log — User is logging food they ate or want saved to today's diary. Includes any phrasing: meals, snacks, ingredients, restaurant orders, "had X", "just ate", "my lunch was", macro guesses with food ("~1500 cal lunch"), photos described as text, Hindi/English mix, partial descriptions. Prefer food_log whenever they are describing intake to record — not when only asking for a hypothetical estimate without logging.

workout_log — Logging a training session: lifts, sets/reps, cardio, sport, walk, gym.

soreness_log — Logging muscle soreness scores or DOMS updates.

nutrition_status — ONLY asking about today's remaining calorie/protein budget ("how much left today?", "what's my protein remaining?"). NOT a meal description. NOT estimating a single meal.

activity_clearance — "Can I run / play pickleball / train legs today?" Set activity when obvious.

injury_update — New or changed injury, pain area, restriction, healed status.

weekly_review — Week summary, recap, progress this week.

weekly_review_approve — Approving a proposed weekly calorie adjustment.

meal_rescue — User needs help hitting protein/calories with what's left today.

daily_plan — Fitness coaching tied to their body or plan: training, nutrition strategy, recovery, sport performance, "should I train X", meal ideas without logging intake, clearance when context is clear. NOT for describing food they already ate (that is food_log). Do NOT answer with macro tables for meals — those come from the food logger.

open_chat — Everything else they might talk about as a human: mental health check-ins, films/shows/books, cricket or sport theory, work/life stress, hobbies, philosophy, venting, casual conversation. NOT logging food/workouts. NOT asking for today's macro numbers.`;

export async function resolveChatIntent(query: string): Promise<ResolvedChatIntent> {
  const rulesIntent = classifyIntent(query) as { type: ChatIntentType; activity?: string };

  // Fast path — no API spend for clear operational intents
  if (rulesIntent.type !== 'daily_plan' && rulesIntent.type !== 'open_chat') {
    return { ...rulesIntent, source: 'rules' };
  }

  if (rulesIntent.type === 'open_chat') {
    return { ...rulesIntent, source: 'rules' };
  }

  // Heuristic open chat before LLM (saves router call on obvious life/film/mental health topics)
  if (looksLikeOpenChat(query)) {
    return { type: 'open_chat', source: 'rules' };
  }

  // Ambiguous natural language — one small LLM call to route correctly
  if (isLlmConfigured()) {
    try {
      return { ...(await classifyIntentWithLlm(query)), source: 'llm' };
    } catch (err) {
      logLlmError('intent-router', err);
      if (looksLikeOpenChat(query)) {
        return { type: 'open_chat', source: 'rules' };
      }
    }
  }

  return { ...rulesIntent, source: 'rules' };
}

async function classifyIntentWithLlm(query: string): Promise<{ type: ChatIntentType; activity?: string }> {
  const response = await openai.chat.completions.create({
    model: llmModel(),
    messages: [
      { role: 'system', content: INTENT_ROUTER_PROMPT },
      { role: 'user', content: query },
    ],
    response_format: jsonSchemaResponseFormat(CHAT_INTENT_SCHEMA, 'intent-router'),
    max_tokens: 80,
  });

  const raw = JSON.parse(response.choices[0]?.message?.content || '{}') as {
    intent?: string;
    activity?: string | null;
  };

  const type = raw.intent as ChatIntentType;
  if (!type) throw new Error('intent-router: missing intent');

  return {
    type,
    activity: raw.activity ?? undefined,
  };
}
