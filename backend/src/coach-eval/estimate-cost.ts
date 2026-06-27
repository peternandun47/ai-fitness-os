import type { CoachEvalScenario } from './types';

/** Rough $ ranges for budgeting — not a billing guarantee. */
export function estimateLiveEvalCost(
  scenarios: CoachEvalScenario[],
  useJudge: boolean
): {
  scenarios: number;
  turns: number;
  estLlmCalls: { low: number; high: number };
  estUsd: { low: number; high: number };
} {
  const turns = scenarios.reduce((sum, s) => sum + s.turns.length, 0);
  const callsPerTurnLow = useJudge ? 3 : 2;
  const callsPerTurnHigh = useJudge ? 7 : 4;
  const estLlmCalls = {
    low: turns * callsPerTurnLow,
    high: turns * callsPerTurnHigh,
  };
  // ~$0.02–0.05 per gpt-4o coach turn + cheap mini calls
  const usdPerTurnLow = useJudge ? 0.03 : 0.02;
  const usdPerTurnHigh = useJudge ? 0.08 : 0.05;
  return {
    scenarios: scenarios.length,
    turns,
    estLlmCalls,
    estUsd: {
      low: Math.round(turns * usdPerTurnLow * 100) / 100,
      high: Math.round(turns * usdPerTurnHigh * 100) / 100,
    },
  };
}

export function formatCostEstimate(
  scenarios: CoachEvalScenario[],
  useJudge: boolean
): string {
  const e = estimateLiveEvalCost(scenarios, useJudge);
  const judge = useJudge ? 'coach + LLM judge' : 'coach only (no judge)';
  return [
    `Live eval: ${e.scenarios} scenarios, ${e.turns} turns (${judge})`,
    `Est. ${e.estLlmCalls.low}–${e.estLlmCalls.high} API calls, ~$${e.estUsd.low}–$${e.estUsd.high}`,
    useJudge
      ? 'Tip: MEAL_VALIDATION_ENABLED=false in .env saves ~1 mini call per meal scenario.'
      : 'Add judge later: npm run coach:eval:live (same golden set, ~2× cost).',
  ].join('\n');
}
