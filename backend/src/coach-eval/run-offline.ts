import { inferCorrectionIntent } from '../services/chat-correction-intent';
import { mergeContextSlices } from '../services/chat-coach-context';
import type { ChatTriageResult } from '../services/chat-llm';
import { assertOfflineRouting } from './assert-turn';
import { OFFLINE_SCENARIOS } from './scenarios/index';
import type { EvalReport, ScenarioResult, TurnResult } from './types';

function effectivePlanAfterCorrection(
  triage: ChatTriageResult,
  correctionKind: string | null
): string {
  if (correctionKind) return 'both';
  return triage.plan;
}

export function runOfflineEval(scenarioIds?: string[]): EvalReport {
  const scenarios = OFFLINE_SCENARIOS.filter(
    (s) => !scenarioIds?.length || scenarioIds.includes(s.id)
  );

  const results: ScenarioResult[] = [];

  for (const scenario of scenarios) {
    const turnResults: TurnResult[] = [];
    const liveHistory = [...(scenario.turns[0]?.history ?? [])];

    for (const turn of scenario.turns) {
      const history = turn.history ?? liveHistory;
      const correction = inferCorrectionIntent(turn.user, history);
      const triage: ChatTriageResult = {
        plan: 'coach',
        contextSlices: [],
        exerciseQuery: null,
        trainingDate: null,
      };
      if (correction) {
        triage.plan = 'both';
        triage.contextSlices = mergeContextSlices(triage.contextSlices, ['nutrition_week']);
      }

      const effectivePlan = effectivePlanAfterCorrection(triage, correction?.kind ?? null);
      const failures = assertOfflineRouting(turn.assert, {
        effectiveTriagePlan: effectivePlan,
        correctionIntent: correction?.kind ?? null,
      });

      turnResults.push({
        user: turn.user,
        response: '(offline — routing only)',
        metadata: { triagePlan: effectivePlan, correctionIntent: correction?.kind ?? null },
        passed: failures.length === 0,
        failures,
      });

      liveHistory.push(
        { id: `u-${turnResults.length}`, role: 'user', content: turn.user, createdAt: '' },
        { id: `a-${turnResults.length}`, role: 'assistant', content: '...', createdAt: '' }
      );
    }

    results.push({
      id: scenario.id,
      title: scenario.title,
      category: scenario.category,
      passed: turnResults.every((t) => t.passed),
      turns: turnResults,
    });
  }

  const failed = results.filter((r) => !r.passed).length;
  return {
    ranAt: new Date().toISOString(),
    mode: 'offline',
    judge: false,
    passed: results.length - failed,
    failed,
    scenarios: results,
  };
}
