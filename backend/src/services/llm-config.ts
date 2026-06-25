export function isLlmConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

/** Structured logging / parsing — cost-efficient default. */
export function llmModel(): string {
  return process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
}

/** Fast routing and action extraction. */
export function llmFastModel(): string {
  return process.env.OPENAI_FAST_MODEL?.trim() || llmModel();
}

/** Coaching conversation — stronger model by default. */
export function llmCoachModel(): string {
  return (
    process.env.OPENAI_COACH_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    'gpt-4o'
  );
}

/** Today page coach brief — defaults to coach model. */
export function llmBriefModel(): string {
  return process.env.OPENAI_BRIEF_MODEL?.trim() || llmCoachModel();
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
