export function isLlmConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function llmModel(): string {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}

export function logLlmError(scope: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
    console.warn(
      `[llm:${scope}] OpenAI quota/billing issue — add credits at https://platform.openai.com/settings/organization/billing`
    );
  } else {
    console.warn(`[llm:${scope}] ${msg}`);
  }
}
