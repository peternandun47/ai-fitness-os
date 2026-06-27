import type { CoachEvalScenario } from '../types';
import { NUTRITION_SCENARIOS } from './nutrition';
import { TRAINING_SCENARIOS } from './training';
import { HEALTH_SCENARIOS } from './health';
import { DIARY_SCENARIOS } from './diary';
import { ROUTING_SCENARIOS } from './routing';
import { buildScenarioSet, poolStats, sampleGeneratedScenarios } from '../scenario-generator';
export const GOLDEN_SCENARIOS: CoachEvalScenario[] = [
  ...NUTRITION_SCENARIOS,
  ...TRAINING_SCENARIOS,
  ...HEALTH_SCENARIOS,
  ...DIARY_SCENARIOS,
];

export const OFFLINE_SCENARIOS = ROUTING_SCENARIOS;

export const COACH_EVAL_SCENARIOS: CoachEvalScenario[] = [...GOLDEN_SCENARIOS, ...OFFLINE_SCENARIOS];

export interface ResolveScenariosOpts {
  scenarioIds?: string[];
  category?: CoachEvalScenario['category'];
  count?: number;
  sample?: number;
  seed?: number;
  goldenOnly?: boolean;
}

export function resolveEvalScenarios(opts: ResolveScenariosOpts = {}): CoachEvalScenario[] {
  if (opts.scenarioIds?.length) {
    const all = buildScenarioSet({ golden: GOLDEN_SCENARIOS, count: 10_000, includeGolden: true });
    return all.filter((s) => opts.scenarioIds!.includes(s.id));
  }

  if (opts.goldenOnly) {
    return opts.category
      ? GOLDEN_SCENARIOS.filter((s) => s.category === opts.category)
      : GOLDEN_SCENARIOS;
  }

  return buildScenarioSet({
    golden: opts.category
      ? GOLDEN_SCENARIOS.filter((s) => s.category === opts.category)
      : GOLDEN_SCENARIOS,
    count: opts.count,
    sample: opts.sample,
    seed: opts.seed,
    category: opts.category,
    goldenOnly: false,
    includeGolden: true,
  });
}

export { poolStats, sampleGeneratedScenarios };

export function scenarioById(id: string): CoachEvalScenario | undefined {
  const all = buildScenarioSet({ golden: GOLDEN_SCENARIOS, count: 10_000, includeGolden: true });
  return all.find((s) => s.id === id);
}

export function scenariosByCategory(category: CoachEvalScenario['category']): CoachEvalScenario[] {
  return resolveEvalScenarios({ count: 10_000, category });
}
