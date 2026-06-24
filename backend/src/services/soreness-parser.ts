import type { SorenessLogPayload } from '@ai-fitness-os/shared';
import { parseSorenessLogPayload } from '@ai-fitness-os/shared';
import { SORENESS_PARSER_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { SORENESS_PARSER_SYSTEM_PROMPT } from '../prompts';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface SorenessEntry {
  muscleGroup: string;
  score: number;
  painVsSoreness?: 'sore' | 'pain';
}

export interface SorenessParseResult {
  entries: SorenessEntry[];
  needsClarification: string[];
}

export function sorenessPayloadToEntries(payload: SorenessLogPayload): SorenessEntry[] {
  return payload.entries.map((e) => ({
    muscleGroup: e.muscle_group,
    score: e.score,
    painVsSoreness: e.pain_vs_soreness,
  }));
}

/** Shape validation for chat-agent `log_soreness`. */
export function parseSorenessStructured(raw: unknown): SorenessParseResult | null {
  const payload = parseSorenessLogPayload(raw);
  if (!payload) return null;
  return {
    entries: sorenessPayloadToEntries(payload),
    needsClarification: payload.needs_clarification,
  };
}

/** LLM soreness parse for form / voice text input. */
export async function parseSorenessText(text: string): Promise<SorenessParseResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { entries: [], needsClarification: ['Which muscle groups and how sore (0-10)?'] };
  }

  if (!isLlmConfigured()) {
    throw new Error('OpenAI API key required for soreness logging');
  }

  try {
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: SORENESS_PARSER_SYSTEM_PROMPT },
        { role: 'user', content: trimmed },
      ],
      response_format: jsonSchemaResponseFormat(SORENESS_PARSER_SCHEMA, 'soreness-parser'),
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty soreness parse response');

    const parsed = parseSorenessStructured(JSON.parse(content));
    if (!parsed) throw new Error('Invalid soreness parse from LLM');
    return parsed;
  } catch (err) {
    logLlmError('soreness-parser', err);
    throw err instanceof Error ? err : new Error('Soreness parse failed');
  }
}
