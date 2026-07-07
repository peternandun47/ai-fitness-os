import {
  CHAT_ACTION_SCHEMA,
  CHAT_MEMORY_EXTRACT_SCHEMA,
  CHAT_TRIAGE_SCHEMA,
  OPEN_CHAT_OUTPUT_SCHEMA,
} from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import {
  CHAT_ACTION_SYSTEM_PROMPT,
  CHAT_COACH_SYSTEM_PROMPT,
  CHAT_MEMORY_EXTRACT_PROMPT,
  CHAT_TRIAGE_SYSTEM_PROMPT,
} from '../prompts';
import { extractCatalogHints, getExerciseCatalogPromptSection } from './exercise-library';
import { normalizeContextSlices, type ContextSlice } from './chat-context-retrieval';
import { buildCoachApiMessages } from './coach-messages';
import { isLlmConfigured, llmCoachModel, llmFastModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import type { ChatMessageRow } from './ui-context';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export type ChatPlan = 'coach' | 'actions' | 'both';

function recentSnippet(messages: ChatMessageRow[], maxTurns = 5): string {
  const turns: string[] = [];
  for (let i = messages.length - 1; i >= 0 && turns.length < maxTurns * 2; i--) {
    const m = messages[i];
    turns.unshift(`${m.role === 'user' ? 'User' : 'Coach'}: ${m.content.slice(0, 400)}`);
  }
  return turns.length ? turns.join('\n') : '';
}

async function structuredCall(
  scope: string,
  model: string,
  systemPrompt: string,
  userContent: string,
  schema: Parameters<typeof jsonSchemaResponseFormat>[0],
  schemaName: string
): Promise<Record<string, unknown>> {
  const response = await openai.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
    response_format: jsonSchemaResponseFormat(schema, schemaName),
  });
  return JSON.parse(response.choices[0]?.message?.content || '{}');
}

export interface ChatTriageResult {
  plan: ChatPlan;
  contextSlices: ContextSlice[];
  exerciseQuery?: string | null;
  trainingDate?: string | null;
}

function parseExerciseQuery(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseTrainingDateField(raw: unknown): string | null {
  if (raw == null || typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  if (trimmed.length !== 10 || trimmed[4] !== '-' || trimmed[7] !== '-') return null;
  const d = new Date(trimmed + 'T12:00:00');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== trimmed) return null;
  return trimmed;
}

export interface TriageChatTurnOptions {
  anchorDate?: string;
}

/** Fast LLM triage — pipeline plan + context slices to retrieve. */
export async function triageChatTurn(
  message: string,
  chatHistory: ChatMessageRow[],
  opts?: TriageChatTurnOptions
): Promise<ChatTriageResult> {
  if (!isLlmConfigured()) {
    return { plan: 'coach', contextSlices: [], exerciseQuery: null, trainingDate: null };
  }

  const recent = recentSnippet(chatHistory);
  const dateLine = opts?.anchorDate
    ? `Athlete local date (today): ${opts.anchorDate}\n\n`
    : '';
  const userContent = recent
    ? `${dateLine}Recent chat:\n${recent}\n\n---\nUser message now:\n${message}`
    : `${dateLine}User message:\n${message}`;

  try {
    const raw = await structuredCall(
      'chat-triage',
      llmFastModel(),
      CHAT_TRIAGE_SYSTEM_PROMPT,
      userContent,
      CHAT_TRIAGE_SCHEMA,
      'chat-triage'
    );
    const plan = raw.plan;
    const contextSlices = normalizeContextSlices(raw.context_slices);
    const exerciseQuery = parseExerciseQuery(raw.exercise_query);
    const trainingDate = parseTrainingDateField(raw.training_date);
    if (plan === 'coach' || plan === 'actions' || plan === 'both') {
      return { plan, contextSlices, exerciseQuery, trainingDate };
    }
  } catch (err) {
    logLlmError('chat-triage', err);
  }
  return { plan: 'coach', contextSlices: [], exerciseQuery: null, trainingDate: null };
}

/** @deprecated Use triageChatTurn */
export async function triageChatPlan(
  message: string,
  chatHistory: ChatMessageRow[]
): Promise<ChatPlan> {
  return (await triageChatTurn(message, chatHistory)).plan;
}

const STREAM_COACH_APPEND = `

This is coach_message shown live to the athlete. Write a complete coaching reply — not a dashboard headline.

DEPTH:
- Analysis questions ("what do you think about my sleep?", recovery, nutrition, training plans) need a thorough answer: roughly 150-350 words unless they explicitly asked for a one-liner.
- Interpret the numbers, compare to their week/baseline when context includes trends, tie to today's training and goals, and give one concrete lever when something is off.
- Do not stop after restating metrics or end with generic motivation ("keep it up") without specifics.

FORMAT:
- Write like a coach talking through the data: short paragraphs (blank line between), insights woven into prose.
- Do not use bullet points, numbered lists, or checklists unless they explicitly asked for multiple options.
- Tables only when they asked for a breakdown table or pasted macros to compare.
- No JSON. No report-style ## section headers.`;

/** Stream coach reply as plain text (strong model, full context). */
export async function* streamCoachText(
  contextBlock: string,
  chatHistory: ChatMessageRow[],
  message: string
): AsyncGenerator<string> {
  const apiMessages = buildCoachApiMessages(
    CHAT_COACH_SYSTEM_PROMPT + STREAM_COACH_APPEND,
    contextBlock,
    chatHistory,
    message
  );

  const stream = await openai.chat.completions.create({
    model: llmCoachModel(),
    messages: apiMessages,
    stream: true,
    max_tokens: 2048,
  });

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (delta) yield delta;
  }
}

/** Extract memory_updates after a streamed coach reply. */
export async function extractMemoryUpdates(
  userMessage: string,
  coachResponse: string,
  memoryContext: string,
  contextBlock?: string
): Promise<unknown[]> {
  if (!isLlmConfigured() || !coachResponse.trim()) return [];

  return extractMemoryStructured('chat-memory-turn', userMessage, memoryContext, contextBlock, coachResponse);
}

/** Extract durable facts from the athlete's message — runs in parallel with coach streaming. */
export async function extractMemoryFromUserTurn(
  userMessage: string,
  memoryContext: string,
  contextBlock?: string
): Promise<unknown[]> {
  if (!isLlmConfigured() || !userMessage.trim()) return [];

  return extractMemoryStructured('chat-memory-user', userMessage, memoryContext, contextBlock);
}

async function extractMemoryStructured(
  scope: string,
  userMessage: string,
  memoryContext: string,
  contextBlock?: string,
  coachResponse?: string
): Promise<unknown[]> {
  try {
    const turnSection = coachResponse?.trim()
      ? [`User: ${userMessage}`, `Coach: ${coachResponse}`, ''].join('\n')
      : [`User message:\n${userMessage}`, ''].join('\n');

    const raw = await structuredCall(
      scope,
      llmCoachModel(),
      CHAT_MEMORY_EXTRACT_PROMPT,
      [
        'Existing memory:',
        memoryContext,
        '',
        contextBlock?.trim() ? `Athlete context:\n${contextBlock}\n` : '',
        turnSection,
        'Return memory_updates for durable facts from this turn.',
      ].join('\n'),
      CHAT_MEMORY_EXTRACT_SCHEMA,
      'chat-memory'
    );
    return Array.isArray(raw.memory_updates) ? raw.memory_updates : [];
  } catch (err) {
    logLlmError(scope, err);
    return [];
  }
}

/** Merge memory update arrays from parallel extractors, deduping identical ops. */
export function mergeMemoryUpdateArrays(...arrays: unknown[][]): unknown[] {
  const seen = new Set<string>();
  const merged: unknown[] = [];

  for (const arr of arrays) {
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const u = item as Record<string, unknown>;
      const fingerprint = `${u.store}|${u.action}|${u.key ?? ''}|${u.value ?? ''}`;
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      merged.push(item);
    }
  }

  return merged;
}

/** Await user-turn extraction (started during stream) + post-stream turn extraction. */
export async function collectStreamMemoryUpdates(
  userMessage: string,
  coachResponse: string,
  memoryContext: string,
  contextBlock: string,
  userTurnPromise: Promise<unknown[]> | null
): Promise<unknown[]> {
  const [fromUser, fromTurn] = await Promise.all([
    userTurnPromise ?? extractMemoryFromUserTurn(userMessage, memoryContext, contextBlock),
    coachResponse.trim()
      ? extractMemoryUpdates(userMessage, coachResponse, memoryContext, contextBlock)
      : Promise.resolve([]),
  ]);
  return mergeMemoryUpdateArrays(fromUser, fromTurn);
}

/** Full-context coaching — strong model, coach_message + memory_updates. */
export async function callCoachLlm(
  contextBlock: string,
  chatHistory: ChatMessageRow[],
  message: string
): Promise<Record<string, unknown>> {
  const apiMessages = buildCoachApiMessages(
    CHAT_COACH_SYSTEM_PROMPT,
    contextBlock,
    chatHistory,
    message
  );
  const response = await openai.chat.completions.create({
    model: llmCoachModel(),
    messages: apiMessages,
    response_format: jsonSchemaResponseFormat(OPEN_CHAT_OUTPUT_SCHEMA, 'chat-coach'),
    max_tokens: 2048,
  });
  return JSON.parse(response.choices[0]?.message?.content || '{}');
}

/** Action extraction — fast model; same context block as coach (base snapshot + retrieved slices). */
export async function callActionLlm(
  contextBlock: string,
  chatHistory: ChatMessageRow[],
  message: string,
  parallelCoach: boolean,
  userId?: string
): Promise<Record<string, unknown>> {
  const userContent = [
    parallelCoach
      ? '(A separate coach call handles the reply — set coach_message to empty string.)'
      : '(Include a brief coach_message acknowledgment for the athlete.)',
    '',
    'Athlete context:',
    contextBlock,
    '',
    `User message:\n${message}`,
  ].join('\n');

  const catalog = await getExerciseCatalogPromptSection({
    hints: extractCatalogHints(message),
    userId,
    limit: 50,
  });
  const systemPrompt = `${CHAT_ACTION_SYSTEM_PROMPT}\n\n${catalog}`;

  return structuredCall(
    'chat-action',
    llmFastModel(),
    systemPrompt,
    userContent,
    CHAT_ACTION_SCHEMA,
    'chat-action'
  );
}

export interface ChatLlmBundle {
  plan: ChatPlan;
  coach?: Record<string, unknown>;
  action?: Record<string, unknown>;
}

/** Run coach / action / parallel based on triage plan (no re-triage). */
export async function runChatLlmPipeline(
  triage: ChatTriageResult,
  message: string,
  contextBlock: string,
  chatHistory: ChatMessageRow[],
  userId?: string
): Promise<ChatLlmBundle> {
  const { plan } = triage;

  if (plan === 'coach') {
    const coach = await callCoachLlm(contextBlock, chatHistory, message);
    return { plan, coach };
  }

  if (plan === 'actions') {
    const action = await callActionLlm(contextBlock, chatHistory, message, false, userId);
    return { plan, action };
  }

  const [coach, action] = await Promise.all([
    callCoachLlm(contextBlock, chatHistory, message),
    callActionLlm(contextBlock, chatHistory, message, true, userId),
  ]);
  return { plan, coach, action };
}

/** Merge coach + action outputs into one raw turn for downstream handlers. */
export function mergeChatLlmOutputs(bundle: ChatLlmBundle): Record<string, unknown> {
  if (bundle.plan === 'coach' && bundle.coach) {
    return { ...bundle.coach, memory_updates: bundle.coach.memory_updates ?? [] };
  }

  if (bundle.plan === 'actions' && bundle.action) {
    return {
      ...bundle.action,
      memory_updates: [],
    };
  }

  const coach = bundle.coach ?? {};
  const action = bundle.action ?? {};
  return {
    ...action,
    coach_message: coach.coach_message ?? action.coach_message ?? '',
    memory_updates: coach.memory_updates ?? [],
  };
}
