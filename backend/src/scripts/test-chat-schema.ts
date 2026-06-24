import '../load-env';
import OpenAI from 'openai';
import { CHAT_AGENT_SCHEMA } from '@ai-fitness-os/shared';
import { jsonSchemaResponseFormat } from '../services/llm-response-format';

async function main() {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 60_000 });
  try {
    const r = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'You are a coach. Return JSON only.' },
        { role: 'user', content: 'are you smart now?' },
      ],
      response_format: jsonSchemaResponseFormat(CHAT_AGENT_SCHEMA, 'chat-agent'),
    });
    console.log('OK', r.choices[0]?.message?.content?.slice(0, 300));
  } catch (e) {
    console.error('FAIL');
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}

main();
