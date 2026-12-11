import { query, queryOne } from '../db/client';
import { processUnifiedChat } from '../services/chat-orchestrator';
import { resolveAthleteLocalDate } from '../utils/athlete-date';
import { clearDayMeals, getOrCreateDailyLog, logMealFromLlmEstimate } from '../services/ledger';
import { computeFiberEaten } from '../services/nutrition-macro-status';
import { assertStructural } from './assert-turn';
import { judgeCoachTurn } from './judge';
import { isQuotaExhausted, resetQuotaExhausted } from '../services/llm-config';
import { resolveEvalScenarios } from './scenarios/index';
import type { CoachEvalScenario, EvalReport, ScenarioResult, TurnResult } from './types';

const EVAL_TURN_DELAY_MS = Number(process.env.COACH_EVAL_TURN_DELAY_MS ?? 8_000);
const RATE_LIMIT_RETRY_MS = Number(process.env.COACH_EVAL_RATE_LIMIT_WAIT_MS ?? 65_000);

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isFallbackTurn(metadata: Record<string, unknown>, response: string): boolean {
  if (metadata.mode === 'fallback' || metadata.reason === 'llm_error' || metadata.reason === 'no_api_key') {
    return true;
  }
  return response.includes("Coach couldn't reach OpenAI");
}

async function runChatTurn(
  userId: string,
  user: string,
  date: string
): Promise<{ response: string; metadata: Record<string, unknown> }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { response, metadata } = await processUnifiedChat(userId, user, date);
    if (!isFallbackTurn(metadata, response)) {
      return { response, metadata };
    }
    const err = String(metadata.error ?? response);
    if (attempt < 2 && (err.includes('Rate limit') || err.includes('429'))) {
      console.error(`[coach-eval] rate limited — waiting ${RATE_LIMIT_RETRY_MS / 1000}s before retry`);
      await sleep(RATE_LIMIT_RETRY_MS);
      continue;
    }
    return { response, metadata };
  }
  return { response: '', metadata: { mode: 'fallback' } };
}

const DEMO_EMAIL = 'demo@aifitness.os';

async function demoUserId(): Promise<string> {
  const row = await queryOne<{ id: string }>('SELECT id FROM users WHERE email = $1', [DEMO_EMAIL]);
  if (!row) {
    throw new Error(`Demo user not found (${DEMO_EMAIL}). Run: npm run db:seed`);
  }
  return row.id;
}

async function resetScenarioState(userId: string, date: string, wipeDiary: boolean) {
  await query('DELETE FROM chat_messages WHERE user_id = $1', [userId]);
  if (wipeDiary) {
    await clearDayMeals(userId, date);
  }
}

async function storedFiberG(userId: string, date: string): Promise<number | null> {
  const dailyLog = await getOrCreateDailyLog(userId, date);
  const rows = await query<{ fiber_best: number | null; carbs_best: number; raw_input_text: string }>(
    `SELECT fiber_best, carbs_best, raw_input_text FROM meals WHERE daily_log_id = $1`,
    [dailyLog.id]
  );
  if (!rows.length) return null;
  const meals = rows.map((m) => ({
    fiber: m.fiber_best != null ? Number(m.fiber_best) : null,
    carbs: Number(m.carbs_best),
    items: [{ displayName: m.raw_input_text, carbs: Number(m.carbs_best) }],
  }));
  return computeFiberEaten(meals);
}

async function loadRecentChat(userId: string): Promise<string> {
  const rows = await query<{ role: string; content: string }>(
    `SELECT role, content FROM chat_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 8`,
    [userId]
  );
  return rows
    .reverse()
    .map((r) => `${r.role === 'user' ? 'User' : 'Coach'}: ${r.content.slice(0, 400)}`)
    .join('\n');
}

async function persistTurn(userId: string, user: string, response: string, metadata: Record<string, unknown>) {
  await query('INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)', [
    userId,
    'user',
    user,
  ]);
  await query(
    'INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, $2, $3, $4)',
    [userId, 'assistant', response, JSON.stringify(metadata)]
  );
}

function filterScenarios(opts?: {
  scenarioIds?: string[];
  category?: CoachEvalScenario['category'];
  count?: number;
  sample?: number;
  seed?: number;
  goldenOnly?: boolean;
}): CoachEvalScenario[] {
  return resolveEvalScenarios({
    scenarioIds: opts?.scenarioIds,
    category: opts?.category,
    count: opts?.count,
    sample: opts?.sample,
    seed: opts?.seed,
    goldenOnly: opts?.goldenOnly,
  });
}

/** Live eval — real coach + LLM judge (default). Structural checks only for DB/actions. */
export async function runLiveEval(opts?: {
  scenarioIds?: string[];
  category?: CoachEvalScenario['category'];
  useJudge?: boolean;
  count?: number;
  sample?: number;
  seed?: number;
  goldenOnly?: boolean;
}): Promise<EvalReport> {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new Error('OPENAI_API_KEY required for live coach eval');
  }

  const useJudge = opts?.useJudge !== false;
  resetQuotaExhausted();
  const userId = await demoUserId();
  const date = await resolveAthleteLocalDate(userId);
  const scenarios = filterScenarios(opts);
  const results: ScenarioResult[] = [];

  console.error(`[coach-eval] live run: ${scenarios.length} scenarios (judge=${useJudge})`);

  let stoppedEarly = false;

  for (let si = 0; si < scenarios.length; si++) {
    if (isQuotaExhausted()) {
      console.error(
        `[coach-eval] OpenAI quota exhausted — stopping at ${si}/${scenarios.length} (partial results)`
      );
      stoppedEarly = true;
      break;
    }

    const scenario = scenarios[si];
    console.error(`[coach-eval] ${si + 1}/${scenarios.length} ${scenario.id}`);
    await resetScenarioState(userId, date, Boolean(scenario.resetDiary));

    const turnResults: TurnResult[] = [];

    for (const turn of scenario.turns) {
      if (isQuotaExhausted()) break;

      const recentChat = await loadRecentChat(userId);
      const destructiveActions = ['clear_day_meals', 'macro_day_total', 'dedupe_meal'];
      const expectedChange = turn.assert.actionsInclude?.find((action) => destructiveActions.includes(action));
      if (expectedChange === 'clear_day_meals') {
        await logMealFromLlmEstimate(userId, date, {
          description: 'Evaluation breakfast', mealType: 'breakfast', caloriesKcal: 320, proteinG: 20,
        });
      }
      let { response, metadata } = await runChatTurn(userId, turn.user, date);
      await persistTurn(userId, turn.user, response, metadata);

      const failures: string[] = [];
      if (expectedChange) {
        const actions = Array.isArray(metadata.actions) ? metadata.actions : [];
        const command = response.match(/\bconfirm diary [0-9a-f]{16}\b/i)?.[0];
        if (actions.some((action) => destructiveActions.includes(action)) || !command) {
          failures.push('Expected a diary preview before any destructive write.');
        } else {
          const confirmed = await runChatTurn(userId, command, date);
          await persistTurn(userId, command, confirmed.response, confirmed.metadata);
          response = `${response}\n\n${confirmed.response}`;
          metadata = confirmed.metadata;
        }
      }
      failures.push(...assertStructural(turn.assert, metadata));
      if (isFallbackTurn(metadata, response)) {
        failures.push(`coach fallback: ${String(metadata.error ?? response).slice(0, 160)}`);
      }

      let dbFiberG: number | null | undefined;
      if (turn.assert.dbFiberG != null) {
        dbFiberG = await storedFiberG(userId, date);
        if (dbFiberG !== turn.assert.dbFiberG) {
          failures.push(`db fiber: expected ${turn.assert.dbFiberG}g, got ${dbFiberG ?? 'null'}`);
        }
      }

      let judgeScore: number | undefined;
      let judgeNotes: string | undefined;
      let judgeGaps: string[] | undefined;

      if (useJudge && turn.assert.judgeCriteria.length > 0) {
        const judge = await judgeCoachTurn({
          scenarioTitle: scenario.title,
          scenarioDescription: scenario.description,
          userMessage: turn.user,
          coachResponse: response,
          recentChat,
          criteria: turn.assert.judgeCriteria,
          metadata,
        });
        judgeScore = judge.score;
        judgeNotes = judge.notes;
        judgeGaps = judge.gaps;
        if (!judge.passed) {
          failures.push(`judge ${judge.score}/5: ${judge.notes}`);
          for (const g of judge.gaps) failures.push(`  gap: ${g}`);
        }
      }

      turnResults.push({
        user: turn.user,
        response,
        metadata,
        passed: failures.length === 0,
        failures,
        judgeScore,
        judgeNotes,
        judgeGaps,
        dbFiberG,
      });
    }

    results.push({
      id: scenario.id,
      title: scenario.title,
      category: scenario.category,
      passed: turnResults.every((t) => t.passed),
      turns: turnResults,
    });

    const mark = turnResults.every((t) => t.passed) ? 'PASS' : 'FAIL';
    console.error(`[coach-eval] ${si + 1}/${scenarios.length} ${mark}: ${scenario.id}`);

    if (si + 1 < scenarios.length && !isQuotaExhausted()) {
      await sleep(EVAL_TURN_DELAY_MS);
    }
  }

  const failed = results.filter((r) => !r.passed).length;
  return {
    ranAt: new Date().toISOString(),
    mode: 'live',
    judge: useJudge,
    passed: results.length - failed,
    failed: stoppedEarly ? failed + (scenarios.length - results.length) : failed,
    totalScenarios: scenarios.length,
    completedScenarios: results.length,
    stoppedEarly,
    quotaExhausted: isQuotaExhausted(),
    scenarios: results,
  };
}
