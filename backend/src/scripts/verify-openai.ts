import '../load-env';
import OpenAI from 'openai';

async function main() {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    console.error('OPENAI_API_KEY is not set in backend/.env');
    process.exit(1);
  }

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const openai = new OpenAI({ apiKey: key });

  try {
    const response = await openai.chat.completions.create({
      model,
      messages: [{ role: 'user', content: 'Reply with exactly: ok' }],
      max_tokens: 8,
    });
    const text = response.choices[0]?.message?.content?.trim();
    console.log(`OpenAI connection OK (${model}): ${text ?? '(empty)'}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
      console.error(
        'OpenAI quota/billing issue — add credits at https://platform.openai.com/settings/organization/billing'
      );
    } else {
      console.error('OpenAI connection failed:', msg);
    }
    process.exit(1);
  }
}

void main();
