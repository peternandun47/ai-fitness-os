import type { CoachRecommendation, ContextPacket } from '@ai-fitness-os/shared';

const ALLOWED_NUMBER_KEYS = [
  'calories_eaten',
  'calories_target',
  'calories_remaining',
  'protein_eaten',
  'protein_target',
  'protein_remaining',
];

export function validateCoachOutput(
  output: CoachRecommendation,
  context: ContextPacket
): CoachRecommendation {
  const allowedValues = new Set<string>();

  allowedValues.add(`calories_remaining:${context.today.calories.remaining}`);
  allowedValues.add(`calories_eaten:${context.today.calories.eaten}`);
  allowedValues.add(`calories_target:${context.today.calories.target}`);
  allowedValues.add(`protein_remaining:${context.today.protein.remaining}`);
  allowedValues.add(`protein_eaten:${context.today.protein.eaten}`);
  allowedValues.add(`protein_target:${context.today.protein.target}`);

  for (const key of ALLOWED_NUMBER_KEYS) {
    const val = context.computedNumbers[key];
    if (val != null) allowedValues.add(`${key.replace(/_/g, '_')}:${val}`);
  }

  const validatedCited = output.numbersCited.filter((cited) => {
    const normalized = cited.replace(/\s/g, '');
    return [...allowedValues].some((a) => normalized.includes(a.replace(/\s/g, '')));
  });

  // Strip hallucinated numbers from rationale (basic guard)
  const safeBullets = output.rationaleBullets.map((b) => stripUnknownNumbers(b, context));

  return {
    ...output,
    numbersCited: validatedCited.length ? validatedCited : [
      `calories_remaining:${context.today.calories.remaining}`,
      `protein_remaining:${context.today.protein.remaining}`,
    ],
    rationaleBullets: safeBullets,
    confidence: Math.min(output.confidence, context.confidence.overall + 0.1),
  };
}

function stripUnknownNumbers(text: string, context: ContextPacket): string {
  const known = new Set([
    context.today.calories.eaten,
    context.today.calories.target,
    context.today.calories.remaining,
    context.today.protein.eaten,
    context.today.protein.target,
    context.today.protein.remaining,
  ].map(String));

  return text.replace(/\b\d+\.?\d*\b/g, (match) => (known.has(match) ? match : '[computed]'));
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
