import type { StructuralChecks, TurnAssertions } from './types';

export function assertStructural(
  checks: StructuralChecks,
  metadata: Record<string, unknown>
): string[] {
  const failures: string[] = [];
  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];

  for (const a of checks.actionsInclude ?? []) {
    if (!actions.includes(a)) failures.push(`actions: missing "${a}" (have: ${actions.join(', ') || 'none'})`);
  }
  for (const a of checks.actionsExclude ?? []) {
    if (actions.includes(a)) failures.push(`actions: should not include "${a}"`);
  }

  return failures;
}

/** Offline routing assertions only. */
export function assertOfflineRouting(
  assert: TurnAssertions,
  ctx: { effectiveTriagePlan?: string; correctionIntent?: string | null }
): string[] {
  const failures: string[] = [];
  const triagePlan = ctx.effectiveTriagePlan ?? '';
  const correctionIntent = ctx.correctionIntent ?? null;

  if (assert.triagePlan != null) {
    const expected = Array.isArray(assert.triagePlan) ? assert.triagePlan : [assert.triagePlan];
    if (!expected.includes(triagePlan)) {
      failures.push(`triagePlan: expected ${expected.join('|')}, got "${triagePlan}"`);
    }
  }

  if (assert.correctionIntent !== undefined && assert.correctionIntent !== correctionIntent) {
    failures.push(`correctionIntent: expected ${String(assert.correctionIntent)}, got ${String(correctionIntent)}`);
  }

  return failures;
}
