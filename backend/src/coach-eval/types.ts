import type { ChatMessageRow } from '../services/ui-context';

/** Hard checks on diary/DB — structural only, no regex on coach prose. */
export interface StructuralChecks {
  actionsInclude?: string[];
  actionsExclude?: string[];
  dbFiberG?: number;
}

export interface TurnAssertions extends StructuralChecks {
  judgeCriteria: string[];
  /** Offline routing tests only */
  triagePlan?: string | string[];
  correctionIntent?: string | null;
}

export interface EvalTurn {
  user: string;
  history?: ChatMessageRow[];
  assert: TurnAssertions;
}

export interface CoachEvalScenario {
  id: string;
  title: string;
  description: string;
  category: 'nutrition' | 'training' | 'health' | 'diary' | 'routing';
  mode: 'offline' | 'live' | 'both';
  turns: EvalTurn[];
  resetDiary?: boolean;
}

export interface TurnResult {
  user: string;
  response: string;
  metadata: Record<string, unknown>;
  passed: boolean;
  failures: string[];
  judgeScore?: number;
  judgeNotes?: string;
  judgeGaps?: string[];
  dbFiberG?: number | null;
}

export interface ScenarioResult {
  id: string;
  title: string;
  category: string;
  passed: boolean;
  turns: TurnResult[];
}

export interface EvalReport {
  ranAt: string;
  mode: 'offline' | 'live';
  judge: boolean;
  passed: number;
  failed: number;
  totalScenarios?: number;
  completedScenarios?: number;
  stoppedEarly?: boolean;
  quotaExhausted?: boolean;
  scenarios: ScenarioResult[];
}
