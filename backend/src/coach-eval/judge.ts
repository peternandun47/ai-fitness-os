import OpenAI from 'openai';
import { COACH_QUALITY_RUBRIC, JUDGE_PASS_THRESHOLD } from './rubric';
import { llmFastModel } from '../services/llm-config';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export interface JudgeInput {
  scenarioTitle: string;
  scenarioDescription?: string;
  userMessage: string;
  coachResponse: string;
  recentChat: string;
  criteria: string[];
  metadata?: Record<string, unknown>;
}

export interface JudgeResult {
  score: number;
  passed: boolean;
  notes: string;
  gaps: string[];
}

function formatMetadataForJudge(metadata: Record<string, unknown> | undefined): string {
  if (!metadata) return '(none)';
  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]).join(', ') : 'none';
  const lines = [
    `triage: ${metadata.triagePlan ?? '?'}`,
    `actions completed: ${actions}`,
  ];
  if (metadata.correctionIntent) lines.push(`correction: ${metadata.correctionIntent}`);
  if (metadata.fiberBest != null) lines.push(`fiber saved: ${metadata.fiberBest}g`);
  return lines.join('\n');
}

/** LLM-as-judge — primary quality gate for live coach eval. */
export async function judgeCoachTurn(input: JudgeInput): Promise<JudgeResult> {
  const criteria = input.criteria.map((c, i) => `${i + 1}. ${c}`).join('\n');

  const prompt = `You grade a fitness coach chatbot reply for an athlete app.

${COACH_QUALITY_RUBRIC}

Scenario: ${input.scenarioTitle}
${input.scenarioDescription ? `Context: ${input.scenarioDescription}` : ''}

Recent chat:
${input.recentChat || '(first message)'}

User now: ${input.userMessage}

Coach reply:
${input.coachResponse}

System metadata this turn:
${formatMetadataForJudge(input.metadata)}

Scenario-specific criteria (ALL must be met for pass):
${criteria}

Return JSON:
{
  "score": 1-5,
  "passed": boolean,
  "notes": "2-3 sentences",
  "gaps": ["specific gap 1", "gap 2"]
}
passed=true only if score>=${JUDGE_PASS_THRESHOLD} and no critical failure on scenario criteria.`;

  const response = await openai.chat.completions.create({
    model: llmFastModel(),
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
  });

  const raw = JSON.parse(response.choices[0]?.message?.content || '{}');
  const score = Number(raw.score);
  const gaps = Array.isArray(raw.gaps) ? raw.gaps.map(String) : [];
  return {
    score: Number.isFinite(score) ? score : 0,
    passed: Boolean(raw.passed),
    notes: String(raw.notes ?? ''),
    gaps,
  };
}
