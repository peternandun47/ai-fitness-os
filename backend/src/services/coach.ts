import type { ContextPacket, CoachRecommendation } from '@ai-fitness-os/shared';
import { COACH_OUTPUT_SCHEMA } from '@ai-fitness-os/shared';
import { WEEKLY_REVIEW_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { DAILY_COACH_SYSTEM_PROMPT, PROFILE_COACH_SYSTEM_PROMPT, WEEKLY_REVIEW_COACH_PROMPT } from '../prompts';
import { validateCoachOutput } from '../validators/coach-output';
import { buildCoachLlmUserMessage } from './llm-coach-context';
import { buildAthleteContext, formatAthleteContextForWeekly } from './athlete-context';
import { formatAthleteContextForChat, formatAthleteContextCompact, type AthleteContext } from './athlete-context';
import { query } from '../db/client';
import {
  applyMemoryUpdates,
  formatMemoryForLlm,
  loadCoachMemory,
  type MemoryUpdate,
} from './coach-memory';
import { isLlmConfigured, llmModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { buildRulesNarrative, type IntelligenceLayer } from './coaching-stack';
import { buildCoachApiMessages } from './coach-messages';
import type { ChatMessageRow } from './ui-context';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export async function generateCoachResponse(
  context: ContextPacket,
  userId: string,
  dailyLogId?: string,
  logDate?: string,
  athleteContext?: AthleteContext,
  chatHistory?: ChatMessageRow[]
): Promise<{
  response: CoachRecommendation;
  formatted: string;
  decisionId?: string;
  memoryUpdates: MemoryUpdate[];
  memoryApplied: string[];
  intelligenceLayer: IntelligenceLayer;
}> {
  let coachOutput: CoachRecommendation;
  let memoryUpdates: MemoryUpdate[] = [];
  let intelligenceLayer: IntelligenceLayer = 'rules-coach';

  if (isLlmConfigured()) {
    try {
      const userQuery = context.request.userQuery;
      const contextBlock = athleteContext
        ? formatAthleteContextCompact(athleteContext, {
            skipRecentChat: Boolean(chatHistory?.length),
          })
        : buildCoachLlmUserMessage(context);
      const apiMessages = buildCoachApiMessages(
        DAILY_COACH_SYSTEM_PROMPT,
        contextBlock,
        chatHistory,
        userQuery
      );
      const response = await openai.chat.completions.create({
        model: llmModel(),
        messages: apiMessages,
        response_format: jsonSchemaResponseFormat(COACH_OUTPUT_SCHEMA, 'coach'),
      });

      const content = response.choices[0]?.message?.content;
      if (content) {
        const raw = JSON.parse(content) as Record<string, unknown>;
        memoryUpdates = mapMemoryUpdates(raw.memory_updates);
        coachOutput = mapCoachOutput(raw);
        intelligenceLayer = 'llm-coach';
      } else {
        coachOutput = buildRulesNarrative(context, athleteContext);
      }
    } catch (err) {
      logLlmError('coach', err);
      coachOutput = buildRulesNarrative(context, athleteContext);
    }
  } else {
    coachOutput = buildRulesNarrative(context, athleteContext);
  }

  const validated = validateCoachOutput(coachOutput, context);
  const formatted = formatCoachResponse(validated);

  const memoryApplied =
    memoryUpdates.length && logDate
      ? await applyMemoryUpdates(userId, memoryUpdates, logDate)
      : [];

  const decision = await query<{ id: string }>(
    `INSERT INTO decisions_recommendations
      (user_id, daily_log_id, request_type, user_query, context_snapshot_json, rules_fired,
       recommendation_json, reasoning_summary, confidence, model_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      userId,
      dailyLogId ?? null,
      context.request.type,
      context.request.userQuery,
      JSON.stringify(context),
      context.rulesResult.rulesFired,
      JSON.stringify(validated),
      validated.rationaleBullets.join(' '),
      validated.confidence,
      process.env.OPENAI_MODEL || llmModel(),
    ]
  );

  return { response: validated, formatted, decisionId: decision[0]?.id, memoryUpdates, memoryApplied, intelligenceLayer };
}

export async function generateProfileCoachResponse(
  context: ContextPacket,
  profileBlock: string,
  userId: string,
  logDate: string
): Promise<{
  response: CoachRecommendation;
  formatted: string;
  memoryApplied: string[];
}> {
  let coachOutput: CoachRecommendation;
  let memoryUpdates: MemoryUpdate[] = [];

  const userContent = `${profileBlock}\n\n## Training context (today)\n${buildCoachLlmUserMessage(context)}`;

  if (isLlmConfigured()) {
    try {
      const apiMessages = buildCoachApiMessages(
        PROFILE_COACH_SYSTEM_PROMPT,
        userContent,
        undefined,
        context.request.userQuery
      );
      const response = await openai.chat.completions.create({
        model: llmModel(),
        messages: apiMessages,
        response_format: jsonSchemaResponseFormat(COACH_OUTPUT_SCHEMA, 'coach'),
      });

      const content = response.choices[0]?.message?.content;
      if (content) {
        const raw = JSON.parse(content) as Record<string, unknown>;
        memoryUpdates = mapMemoryUpdates(raw.memory_updates);
        coachOutput = mapCoachOutput(raw);
      } else {
        coachOutput = generateDeterministicCoachResponse(context);
      }
    } catch (err) {
      logLlmError('profile-coach', err);
      coachOutput = generateDeterministicCoachResponse(context);
    }
  } else {
    coachOutput = {
      responseType: 'profile_coach',
      headline: 'Profile coach',
      coachMessage:
        "Let's nail down your goals and numbers together. Tell me what you're chasing over the next 8–12 weeks — body comp, strength, or both — and we'll turn that into targets you can save on this page.",
      recommendation: {},
      rationaleBullets: [
        'Share your goals, strength targets, and schedule — I will help you turn them into saved profile fields.',
        'Use the form on this page to save calorie and protein targets after we agree on numbers.',
      ],
      tradeoffs: [],
      stopConditions: [],
      followUpQuestions: ['What is your main goal for the next 8–12 weeks?'],
      numbersCited: [],
      confidence: 0.7,
    };
  }

  const validated = validateCoachOutput(coachOutput, context);
  const formatted = formatCoachResponse(validated);
  const memoryApplied =
    memoryUpdates.length ? await applyMemoryUpdates(userId, memoryUpdates, logDate) : [];

  return { response: validated, formatted, memoryApplied };
}

function mapMemoryUpdates(raw: unknown): MemoryUpdate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .map((u) => ({
      store: u.store as MemoryUpdate['store'],
      action: u.action as MemoryUpdate['action'],
      key: (u.key as string | null) ?? null,
      value: String(u.value ?? ''),
    }))
    .filter((u) => u.store && u.action);
}

function mapCoachOutput(raw: Record<string, unknown>): CoachRecommendation {
  return {
    responseType: raw.response_type as string,
    headline: raw.headline as string,
    coachMessage: raw.coach_message as string | undefined,
    recommendation: raw.recommendation as Record<string, unknown>,
    rationaleBullets: raw.rationale_bullets as string[],
    tradeoffs: raw.tradeoffs as string[],
    stopConditions: raw.stop_conditions as string[],
    nutritionNote: raw.nutrition_note as string | undefined,
    followUpQuestions: raw.follow_up_questions as string[],
    numbersCited: raw.numbers_cited as string[],
    confidence: raw.confidence as number,
  };
}

export function generateDeterministicCoachResponse(
  context: ContextPacket,
  athleteContext?: AthleteContext
): CoachRecommendation {
  return buildRulesNarrative(context, athleteContext);
}

export function formatCoachResponse(coach: CoachRecommendation): string {
  if (coach.coachMessage?.trim()) {
    return coach.coachMessage.trim();
  }
  return synthesizeCoachProse(coach);
}

function synthesizeCoachProse(coach: CoachRecommendation): string {
  const parts: string[] = [coach.headline];

  if (coach.rationaleBullets.length) {
    parts.push(coach.rationaleBullets.join(' '));
  }

  if (coach.recommendation.verdict === 'allowed_with_limits') {
    parts.push('Keep it to about 30 minutes at 60–70% effort today.');
  }

  if (coach.nutritionNote) {
    parts.push(coach.nutritionNote);
  }

  if (coach.tradeoffs.length) {
    parts.push(coach.tradeoffs.join(' '));
  }

  if (coach.stopConditions.length) {
    parts.push(`Stop if: ${coach.stopConditions.join('; ')}.`);
  }

  if (coach.followUpQuestions.length) {
    parts.push(coach.followUpQuestions[0]);
  }

  return parts.filter(Boolean).join('\n\n');
}

export async function generateWeeklyReviewNarrative(
  metrics: Record<string, unknown>,
  userId: string
): Promise<{ summary: string; wins: string[]; leaks: string[]; adjustment: string; proposedCalorieChange: number }> {
  if (process.env.OPENAI_API_KEY) {
    const date = new Date().toISOString().split('T')[0];
    const athleteCtx = await buildAthleteContext(userId, date);
    const brief = formatAthleteContextForWeekly(athleteCtx, metrics);
    const response = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: WEEKLY_REVIEW_COACH_PROMPT },
        {
          role: 'user',
          content: `${brief}\n\nWrite the weekly review.`,
        },
      ],
      response_format: jsonSchemaResponseFormat(WEEKLY_REVIEW_SCHEMA, 'weekly-review'),
    });
    const parsed = JSON.parse(response.choices[0]?.message?.content || '{}');
    return {
      summary: parsed.summary || '',
      wins: parsed.wins || [],
      leaks: parsed.leaks || [],
      adjustment: parsed.adjustment || '',
      proposedCalorieChange: parsed.proposed_calorie_change ?? 0,
    };
  }

  return generateDeterministicWeeklyReview(metrics);
}

function generateDeterministicWeeklyReview(metrics: Record<string, unknown>) {
  const weightDelta = metrics.weightDeltaKg as number | null;
  const proteinHitRate = metrics.proteinHitRate as number;
  const wins: string[] = [];
  const leaks: string[] = [];

  if (weightDelta != null && weightDelta < 0) wins.push(`Weight trend down ${Math.abs(weightDelta)} kg`);
  if (proteinHitRate >= 70) wins.push(`Protein hit ${proteinHitRate}% of days`);
  else leaks.push(`Protein only hit ${proteinHitRate}% of days`);

  if (weightDelta != null && weightDelta > 0.3) leaks.push('Weight trending up. Review weekend intake.');

  let proposedCalorieChange = 0;
  if (weightDelta != null && weightDelta > 0.4) proposedCalorieChange = -100;
  if (weightDelta != null && weightDelta < -0.5) proposedCalorieChange = 100;

  return {
    summary: `Week review: weight delta ${weightDelta ?? 'N/A'} kg, protein hit rate ${proteinHitRate}%`,
    wins,
    leaks,
    adjustment: proposedCalorieChange !== 0
      ? `Adjust calories by ${proposedCalorieChange > 0 ? '+' : ''}${proposedCalorieChange} kcal`
      : 'Keep current targets',
    proposedCalorieChange,
  };
}
