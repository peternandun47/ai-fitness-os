import OpenAI from 'openai';
import { OPEN_CHAT_OUTPUT_SCHEMA } from '@ai-fitness-os/shared';
import { OPEN_CHAT_SYSTEM_PROMPT } from '../prompts';
import { formatAthleteSnapshotLight, type AthleteContext } from './athlete-context';
import { buildCoachApiMessages } from './coach-messages';
import {
  applyMemoryUpdates,
  type MemoryUpdate,
} from './coach-memory';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import type { IntelligenceLayer } from './coaching-stack';
import type { ChatMessageRow } from './ui-context';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface OpenChatResult {
  formatted: string;
  memoryUpdates: MemoryUpdate[];
  memoryApplied: string[];
  intelligenceLayer: IntelligenceLayer;
}

function mapMemoryUpdates(raw: unknown): MemoryUpdate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .map((u) => ({
      store: u.store as MemoryUpdate['store'],
      action: u.action as MemoryUpdate['action'],
      key: (u.key as string | null) ?? null,
      value: String(u.value ?? ''),
    }))
    .filter((u) => u.store && u.action);
}

function rulesOpenChatFallback(query: string): string {
  const lower = query.toLowerCase();
  if (/\b(suicid|kill myself|self.?harm|want to die|end it)\b/.test(lower)) {
    return "I'm really glad you said something. What you're describing is serious — please reach out to someone who can help right now: a crisis line, therapist, or someone you trust. I'm here for the everyday stuff too, but you deserve proper support for this.";
  }
  if (/\b(anxious|anxiety|depressed|depression|mental health|stressed|overwhelmed|burnt out)\b/.test(lower)) {
    return "Thanks for trusting me with that. I'm not a therapist, but I do care how you're doing — sleep, movement, and routine often help when life feels heavy. If it's been going on a while or feels unmanageable, talking to a professional is worth it.\n\nWhen you want to train or eat, I've got your numbers and plan. What's weighing on you most right now?";
  }
  if (/\b(movie|film|netflix|series|show|watch)\b/.test(lower)) {
    return "I'm up for that conversation — films, shows, whatever you're into. My deeper takes work best when the API is connected; right now I can still log food and workouts and pull today's macros from your diary.\n\nWhat did you watch or what are you in the mood for?";
  }
  return "I'm here for the full picture — training, food, life, random tangents. Right now my richer reasoning needs the API connected; I can still handle logging and today's numbers from your ledger.\n\nWhat's on your mind?";
}

export async function generateOpenChatResponse(
  userId: string,
  userQuery: string,
  athleteContext: AthleteContext,
  chatHistory: ChatMessageRow[] | undefined,
  logDate: string
): Promise<OpenChatResult> {
  let formatted: string;
  let memoryUpdates: MemoryUpdate[] = [];
  let intelligenceLayer: IntelligenceLayer = 'rules-open-chat';

  if (isLlmConfigured()) {
    try {
      const contextBlock = formatAthleteSnapshotLight(athleteContext);
      const apiMessages = buildCoachApiMessages(
        OPEN_CHAT_SYSTEM_PROMPT,
        contextBlock,
        chatHistory,
        userQuery
      );
      const response = await openai.chat.completions.create({
        model: llmModel(),
        messages: apiMessages,
        response_format: jsonSchemaResponseFormat(OPEN_CHAT_OUTPUT_SCHEMA, 'open-chat'),
      });

      const content = response.choices[0]?.message?.content;
      if (content) {
        const raw = JSON.parse(content) as {
          coach_message?: string;
          memory_updates?: unknown;
        };
        formatted = raw.coach_message?.trim() || rulesOpenChatFallback(userQuery);
        memoryUpdates = mapMemoryUpdates(raw.memory_updates);
        intelligenceLayer = 'llm-open-chat';
      } else {
        formatted = rulesOpenChatFallback(userQuery);
      }
    } catch (err) {
      logLlmError('open-chat', err);
      formatted = rulesOpenChatFallback(userQuery);
    }
  } else {
    formatted = rulesOpenChatFallback(userQuery);
  }

  const memoryApplied =
    memoryUpdates.length ? await applyMemoryUpdates(userId, memoryUpdates, logDate) : [];

  return { formatted, memoryUpdates, memoryApplied, intelligenceLayer };
}
