let quotaExhausted = false;

export function isLlmConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function isQuotaExhausted(): boolean {
  return quotaExhausted;
}

export function markQuotaExhausted(): void {
  quotaExhausted = true;
}

/** Reset between eval runs in the same process (tests). */
export function resetQuotaExhausted(): void {
  quotaExhausted = false;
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

/** Meal macro estimation from natural language (chat re-estimate pass). */
export function llmMealEstimateModel(): string {
  return process.env.MEAL_ESTIMATE_MODEL?.trim() || llmModel();
}

export function isBillingQuotaError(msg: string): boolean {
  const m = msg.toLowerCase();
  if (m.includes('rate limit') || m.includes('tokens per min') || m.includes('tpm') || m.includes('rpm')) {
    return false;
  }
  return (
    m.includes('insufficient_quota') ||
    m.includes('exceeded your current quota') ||
    (m.includes('billing') && !m.includes('rate'))
  );
}

export function isRateLimitError(msg: string): boolean {
  const m = msg.toLowerCase();
  return m.includes('rate limit') || m.includes('tokens per min') || m.includes('429');
}

export function logLlmError(scope: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (isBillingQuotaError(msg)) {
    markQuotaExhausted();
    console.warn(
      `[llm:${scope}] OpenAI quota/billing issue. Add credits at https://platform.openai.com/settings/organization/billing`
    );
  } else if (isRateLimitError(msg)) {
    console.warn(`[llm:${scope}] Rate limited — wait and retry (${msg.slice(0, 120)})`);
  } else {
    console.warn(`[llm:${scope}] ${msg}`);
  }
}
