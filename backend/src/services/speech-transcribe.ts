import OpenAI from 'openai';
import { toFile } from 'openai/uploads';
import { isLlmConfigured, logLlmError } from './llm-config';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const WHISPER_MODEL = process.env.OPENAI_WHISPER_MODEL?.trim() || 'whisper-1';

const FITNESS_PROMPT =
  'Fitness coaching: meals, macros, dal, roti, rice, chicken, workouts, bench press, sets, reps, kg, RPE, strain, recovery.';

const MAX_BYTES = 6 * 1024 * 1024;

function extensionForContentType(contentType: string): string {
  if (contentType.includes('mp4') || contentType.includes('m4a')) return 'm4a';
  if (contentType.includes('mpeg') || contentType.includes('mp3')) return 'mp3';
  if (contentType.includes('ogg')) return 'ogg';
  if (contentType.includes('wav')) return 'wav';
  return 'webm';
}

export async function transcribeSpeechAudio(buffer: Buffer, contentType: string): Promise<string> {
  if (!buffer?.length) {
    throw new Error('Empty audio');
  }
  if (!isLlmConfigured()) {
    throw new Error('OpenAI API key required for voice input');
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error('Audio clip too large — keep recordings under one minute');
  }

  const type = contentType.split(';')[0]?.trim() || 'audio/webm';
  const file = await toFile(buffer, `speech.${extensionForContentType(type)}`, { type });

  try {
    const result = await openai.audio.transcriptions.create({
      file,
      model: WHISPER_MODEL,
      language: 'en',
      prompt: FITNESS_PROMPT,
    });
    return result.text.trim();
  } catch (err) {
    logLlmError('whisper', err);
    throw new Error('Could not transcribe audio');
  }
}
