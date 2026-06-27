import type { CoachRecommendation } from '@ai-fitness-os/shared';
import { WEEKLY_REVIEW_SCHEMA } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { WEEKLY_REVIEW_COACH_PROMPT } from '../prompts';
import { buildAthleteContext, formatAthleteContextForWeekly } from './athlete-context';
import { isLlmConfigured, llmModel } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

export function formatCoachResponse(coach: CoachRecommendation): string {
  if (coach.coachMessage?.trim()) {
    return coach.coachMessage.trim();
  }
  const parts: string[] = [coach.headline];
  if (coach.rationaleBullets.length) parts.push(coach.rationaleBullets.join(' '));
  if (coach.nutritionNote) parts.push(coach.nutritionNote);
  if (coach.followUpQuestions.length) parts.push(coach.followUpQuestions[0]);
  return parts.filter(Boolean).join('\n\n');
}

export async function generateWeeklyReviewNarrative(
  metrics: Record<string, unknown>,
  userId: string
): Promise<{
  summary: string;
  wins: string[];
  leaks: string[];
  adjustment: string;
  proposedCalorieChange: number;
  source: 'llm' | 'rules';
}> {
  if (isLlmConfigured()) {
    const date = new Date().toISOString().split('T')[0];
    const athleteCtx = await buildAthleteContext(userId, date);
    const brief = formatAthleteContextForWeekly(athleteCtx, metrics);
    const response = await openai.chat.completions.create({
      model: llmModel(),
      messages: [
        { role: 'system', content: WEEKLY_REVIEW_COACH_PROMPT },
        { role: 'user', content: `${brief}\n\nWrite the weekly review.` },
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
      source: 'llm',
    };
  }

  return { ...generateDeterministicWeeklyReview(metrics), source: 'rules' as const };
}

export function generateDeterministicWeeklyReview(metrics: Record<string, unknown>) {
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
    adjustment:
      proposedCalorieChange !== 0
        ? `Adjust calories by ${proposedCalorieChange > 0 ? '+' : ''}${proposedCalorieChange} kcal`
        : 'Keep current targets',
    proposedCalorieChange,
    source: 'rules' as const,
  };
}
