import type { CoachRecommendation } from '@ai-fitness-os/shared';
import { removeWhitespace, stripUnknownNumberTokens } from '@ai-fitness-os/shared';

export interface CoachValidationContext {
  citeableNumbers: Record<string, string | number | null>;
  calories: { eaten: number; target: number; remaining: number };
  protein: { eaten: number; target: number; remaining: number };
  confidenceOverall: number;
}

export function validateCoachOutput(
  output: CoachRecommendation,
  context: CoachValidationContext
): CoachRecommendation {
  const allowedValues = new Set<string>();

  for (const [key, val] of Object.entries(context.citeableNumbers)) {
    if (val != null) allowedValues.add(`${key}:${val}`);
  }

  allowedValues.add(`calories_remaining:${context.calories.remaining}`);
  allowedValues.add(`calories_eaten:${context.calories.eaten}`);
  allowedValues.add(`calories_target:${context.calories.target}`);
  allowedValues.add(`protein_remaining:${context.protein.remaining}`);
  allowedValues.add(`protein_eaten:${context.protein.eaten}`);
  allowedValues.add(`protein_target:${context.protein.target}`);

  const validatedCited = output.numbersCited.filter((cited) => {
    const normalized = removeWhitespace(cited);
    return [...allowedValues].some((a) => normalized.includes(removeWhitespace(a)));
  });

  const safeBullets = output.rationaleBullets.map((b) => stripUnknownNumbers(b, context));

  return {
    ...output,
    coachMessage: output.coachMessage
      ? stripUnknownNumbers(output.coachMessage, context)
      : output.coachMessage,
    numbersCited: validatedCited.length
      ? validatedCited
      : [
          `calories_remaining:${context.calories.remaining}`,
          `protein_remaining:${context.protein.remaining}`,
        ],
    rationaleBullets: safeBullets,
    confidence: Math.min(output.confidence, context.confidenceOverall + 0.1),
  };
}

function stripUnknownNumbers(text: string, context: CoachValidationContext): string {
  const known = new Set(
    [
      context.calories.eaten,
      context.calories.target,
      context.calories.remaining,
      context.protein.eaten,
      context.protein.target,
      context.protein.remaining,
    ].map(String)
  );

  return stripUnknownNumberTokens(text, known);
}

export function validateWeeklyNumbersCited(
  cited: string[],
  metrics: Record<string, unknown>
): string[] {
  const allowed = new Set<string>();
  for (const [k, v] of Object.entries(metrics)) {
    if (typeof v === 'number') allowed.add(`${k}:${v}`);
  }
  return cited.filter((c) => [...allowed].some((a) => c.includes(a.split(':')[0])));
}
