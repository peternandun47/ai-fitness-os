import type { ContextPacket, CoachRecommendation } from '@ai-fitness-os/shared';
import { COACH_OUTPUT_SCHEMA } from '@ai-fitness-os/shared';
import { WEEKLY_REVIEW_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { DAILY_COACH_SYSTEM_PROMPT, PROFILE_COACH_SYSTEM_PROMPT, WEEKLY_REVIEW_COACH_PROMPT } from '../prompts';
import { validateCoachOutput } from '../validators/coach-output';
import { buildCoachLlmUserMessage, buildWeeklyLlmContext } from './llm-coach-context';
import { query } from '../db/client';
import {
  applyMemoryUpdates,
  formatMemoryForLlm,
  loadCoachMemory,
  type MemoryUpdate,
} from './coach-memory';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export async function generateCoachResponse(
  context: ContextPacket,
  userId: string,
  dailyLogId?: string,
  logDate?: string
): Promise<{
  response: CoachRecommendation;
  formatted: string;
  decisionId?: string;
  memoryUpdates: MemoryUpdate[];
  memoryApplied: string[];
}> {
  let coachOutput: CoachRecommendation;
  let memoryUpdates: MemoryUpdate[] = [];

  if (process.env.OPENAI_API_KEY) {
    const response = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: DAILY_COACH_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${buildCoachLlmUserMessage(context)}\n\nRespond with coaching JSON.`,
        },
      ],
      response_format: { type: 'json_schema', json_schema: COACH_OUTPUT_SCHEMA },
    });

    const content = response.choices[0]?.message?.content;
    if (content) {
      const raw = JSON.parse(content) as Record<string, unknown>;
      memoryUpdates = mapMemoryUpdates(raw.memory_updates);
      coachOutput = mapCoachOutput(raw);
    } else {
      coachOutput = generateDeterministicCoachResponse(context);
    }
  } else {
    coachOutput = generateDeterministicCoachResponse(context);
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
      process.env.OPENAI_MODEL || 'deterministic',
    ]
  );

  return { response: validated, formatted, decisionId: decision[0]?.id, memoryUpdates, memoryApplied };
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

  const userContent = `${profileBlock}\n\n## User message\n${context.request.userQuery}\n\n## Training context (today)\n${buildCoachLlmUserMessage(context)}\n\nRespond with coaching JSON.`;

  if (process.env.OPENAI_API_KEY) {
    const response = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: PROFILE_COACH_SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
      response_format: { type: 'json_schema', json_schema: COACH_OUTPUT_SCHEMA },
    });

    const content = response.choices[0]?.message?.content;
    if (content) {
      const raw = JSON.parse(content) as Record<string, unknown>;
      memoryUpdates = mapMemoryUpdates(raw.memory_updates);
      coachOutput = mapCoachOutput(raw);
    } else {
      coachOutput = generateDeterministicCoachResponse(context);
    }
  } else {
    coachOutput = {
      responseType: 'profile_coach',
      headline: 'Profile coach',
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

export function generateDeterministicCoachResponse(context: ContextPacket): CoachRecommendation {
  const { rulesResult, request, today } = context;
  const activity = request.activity ?? 'activity';

  if (request.type === 'nutrition_status') {
    return {
      responseType: 'nutrition_status',
      headline: `${today.calories.remaining} kcal and ${today.protein.remaining}g protein left`,
      recommendation: {
        caloriesRemaining: today.calories.remaining,
        proteinRemaining: today.protein.remaining,
      },
      rationaleBullets: [
        `You've eaten ${today.calories.eaten} of ${today.calories.target} kcal`,
        `Protein: ${today.protein.eaten}g of ${today.protein.target}g`,
      ],
      tradeoffs: [],
      stopConditions: [],
      followUpQuestions: today.protein.remaining > 40 ? ['Want a protein-focused meal suggestion?'] : [],
      numbersCited: [
        `calories_remaining:${today.calories.remaining}`,
        `protein_remaining:${today.protein.remaining}`,
      ],
      confidence: 0.95,
    };
  }

  if (rulesResult.decision === 'blocked') {
    return {
      responseType: 'coaching_recommendation',
      headline: `Not recommended today`,
      recommendation: { activity, verdict: 'blocked' },
      rationaleBullets: [
        `Rules blocked: ${rulesResult.hardBlocks.join(', ')}`,
        ...rulesResult.warnings,
      ],
      tradeoffs: ['Pushing through may extend recovery or risk injury'],
      stopConditions: ['Any sharp pain? Stop immediately.'],
      followUpQuestions: [],
      numbersCited: [`calories_remaining:${today.calories.remaining}`],
      confidence: context.confidence.overall,
    };
  }

  if (rulesResult.decision === 'allowed_with_limits') {
    return {
      responseType: 'coaching_recommendation',
      headline: 'Allowed with limits',
      recommendation: {
        activity,
        verdict: 'allowed_with_limits',
        durationMin: 30,
        effort: '60-70%',
      },
      rationaleBullets: [
        rulesResult.rulesFired.includes('M001') ? 'High leg DOMS from recent training' : 'Local soreness is the limiter',
        context.recovery.recoveryBand !== 'poor'
          ? 'Systemic recovery is acceptable'
          : 'Recovery is moderate. Keep effort controlled.',
        `Nutrition OK: ${today.calories.remaining} kcal and ${today.protein.remaining}g protein left`,
      ],
      tradeoffs: ['Short session preserves recovery for tomorrow\'s training'],
      stopConditions: ['Groin/adductor pull feeling', 'Achilles stiffness >3/10', 'Sharp pain'],
      nutritionNote:
        today.protein.remaining > 30 ? 'Consider 25-30g protein before activity' : undefined,
      followUpQuestions: [],
      numbersCited: [
        `calories_remaining:${today.calories.remaining}`,
        `protein_remaining:${today.protein.remaining}`,
      ],
      confidence: context.confidence.overall,
    };
  }

  return {
    responseType: 'coaching_recommendation',
    headline: 'Good to go',
    recommendation: { activity, verdict: 'allowed' },
    rationaleBullets: [
      context.computedNumbers.workout_recommendation as string,
      context.computedNumbers.recovery_recommendation as string,
    ],
    tradeoffs: [],
    stopConditions: ['Stop if pain exceeds usual soreness'],
    followUpQuestions: [],
    numbersCited: [`calories_remaining:${today.calories.remaining}`],
    confidence: context.confidence.overall,
  };
}

function formatCoachResponse(coach: CoachRecommendation): string {
  const lines = [`**${coach.headline}**`, ''];

  if (coach.rationaleBullets.length) {
    lines.push('**Why**');
    lines.push(...coach.rationaleBullets.map((b) => `• ${b}`));
  }

  if (coach.recommendation.verdict === 'allowed_with_limits') {
    lines.push('', '**Do today**', '• Max 30 min at 60–70% effort');
  }

  if (coach.tradeoffs.length) {
    lines.push('', '**Tradeoffs**', ...coach.tradeoffs.map((t) => `• ${t}`));
  }

  if (coach.stopConditions.length) {
    lines.push('', '**Stop if**', ...coach.stopConditions.map((s) => `• ${s}`));
  }

  if (coach.nutritionNote) lines.push('', `**Nutrition:** ${coach.nutritionNote}`);

  if (coach.followUpQuestions.length) {
    lines.push('', '**Ask me**', ...coach.followUpQuestions.map((q) => `• ${q}`));
  }

  return lines.join('\n');
}

export async function generateWeeklyReviewNarrative(
  metrics: Record<string, unknown>,
  userId: string
): Promise<{ summary: string; wins: string[]; leaks: string[]; adjustment: string; proposedCalorieChange: number }> {
  if (process.env.OPENAI_API_KEY) {
    const brief = buildWeeklyLlmContext(metrics);
    const memory = await loadCoachMemory(userId);
    const memoryBlock = formatMemoryForLlm(memory);
    const response = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: WEEKLY_REVIEW_COACH_PROMPT },
        {
          role: 'user',
          content: `${brief}\n\n## Athlete memory\n${memoryBlock}\n\nWrite the weekly review.`,
        },
      ],
      response_format: { type: 'json_schema', json_schema: WEEKLY_REVIEW_SCHEMA },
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
