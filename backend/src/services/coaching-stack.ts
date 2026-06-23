/**
 * Coaching stack — how intelligence works without burning API credits.
 *
 * Layer 1: Ledger + calculations (deterministic macros, weight trends)
 * Layer 2: Rules engine (safety, injury, recovery gates)
 * Layer 3: Recommendation engine (workout/cardio/recovery targets)
 * Layer 4: LLM (natural language, parsing, judgment) — only where layers 1–3 can't
 *
 * The LLM never invents numbers. It interprets the stack and coaches like a human.
 */

import type { ContextPacket, CoachRecommendation } from '@ai-fitness-os/shared';
import type { AthleteContext } from './athlete-context';

export type IntelligenceLayer =
  | 'llm-coach'
  | 'rules-coach'
  | 'llm-router'
  | 'rules-router'
  | 'llm-parser'
  | 'rules-parser'
  | 'llm-open-chat'
  | 'rules-open-chat';

export function buildRulesNarrative(
  context: ContextPacket,
  athleteContext?: AthleteContext
): CoachRecommendation {
  const { request, rulesResult, today } = context;
  const rec = athleteContext?.recommendation;
  const workoutRec =
    rec?.workoutRecommendation ??
    String(context.computedNumbers.workout_recommendation ?? 'Follow your planned session.');
  const cardioRec =
    rec?.cardioRecommendation ?? String(context.computedNumbers.cardio_recommendation ?? '');
  const recoveryRec =
    rec?.recoveryRecommendation ?? String(context.computedNumbers.recovery_recommendation ?? '');
  const memoryLine = athleteContext?.narrative.memory?.split('\n')[0];
  const query = request.userQuery.trim();

  if (request.type === 'nutrition_status') {
    const nothingLogged = today.calories.eaten === 0 && today.protein.eaten === 0;
    const coachMessage = nothingLogged
      ? `I don't see anything logged yet today — you're working with a ${today.calories.target} kcal budget and ${today.protein.target}g protein target.\n\nTell me what you ate in plain language and I'll log it. Chat estimates don't count until they're in your diary.`
      : `You're at ${today.calories.eaten} of ${today.calories.target} kcal and ${today.protein.eaten}g of ${today.protein.target}g protein. That leaves roughly ${today.calories.remaining} kcal and ${today.protein.remaining}g protein for the rest of the day.${
          today.protein.remaining > 40
            ? " If you want, I can suggest a protein-forward meal for your next slot."
            : ''
        }`;
    return baseOutput('nutrition_status', coachMessage, context, []);
  }

  if (request.type === 'activity_clearance') {
    const activity = request.activity?.replace(/_/g, ' ') ?? 'that session';
    let coachMessage: string;
    if (rulesResult.decision === 'blocked' || rulesResult.decision === 'rest_only') {
      coachMessage = `I'd skip ${activity} today. ${
        rulesResult.hardBlocks.length
          ? `Active limits: ${rulesResult.hardBlocks.join(', ')}. `
          : ''
      }${recoveryRec}\n\n${rulesResult.warnings[0] ?? 'Recovery and safety come first — we can train hard another day.'}`;
    } else if (rulesResult.decision === 'allowed_with_limits') {
      coachMessage = `${activity} is on the table, but keep it controlled — think 30 minutes around 60–70% effort.\n\n${cardioRec || workoutRec}\n\nYou've got ${today.calories.remaining} kcal and ${today.protein.remaining}g protein left if you need to fuel it. Back off on sharp pain or achilles stiffness above 3/10.`;
    } else {
      coachMessage = `Yes — ${activity} looks reasonable today.\n\n${cardioRec || workoutRec} ${recoveryRec}\n\nYou're at ${today.calories.remaining} kcal and ${today.protein.remaining}g protein remaining if you need to adjust fueling.`;
    }
    return baseOutput('coaching_recommendation', coachMessage, context, [
      `calories_remaining:${today.calories.remaining}`,
      `protein_remaining:${today.protein.remaining}`,
    ]);
  }

  if (request.type === 'meal_rescue') {
    const coachMessage = `Let's close the gap with what you have left: ${today.protein.remaining}g protein and ${today.calories.remaining} kcal.\n\nA practical play is a protein anchor — Greek yogurt or curd, eggs, or a chicken/paneer portion — plus something easy on calories if you're tight on the deficit. ${workoutRec}`;
    return baseOutput('meal_rescue', coachMessage, context, [
      `protein_remaining:${today.protein.remaining}`,
      `calories_remaining:${today.calories.remaining}`,
    ]);
  }

  if (rulesResult.decision === 'blocked' || rulesResult.decision === 'rest_only') {
    const coachMessage = `Today's a pull-back day. ${recoveryRec}\n\n${
      rulesResult.hardBlocks.length ? `Hard limits: ${rulesResult.hardBlocks.join(', ')}. ` : ''
    }${rulesResult.warnings.join(' ') || 'Let recovery do its job.'}\n\n${
      query.length > 10 ? `On "${truncate(query, 80)}" — the smart move is rest or easy mobility, not forcing volume.` : ''
    }`;
    return baseOutput('coaching_recommendation', coachMessage, context, []);
  }

  if (rulesResult.decision === 'allowed_with_limits') {
    const coachMessage = `You can train, but don't try to win the day.\n\n${workoutRec} ${cardioRec}\n\nKeep effort capped — about 30 minutes at 60–70% if you're adding cardio. ${today.protein.remaining}g protein still to hit; ${today.calories.remaining} kcal left in the budget.${
      memoryLine ? `\n\nI'm keeping in mind: ${truncate(memoryLine, 120)}` : ''
    }`;
    return baseOutput('coaching_recommendation', coachMessage, context, [
      `calories_remaining:${today.calories.remaining}`,
    ]);
  }

  // daily_plan / general coaching — synthesize from engine outputs
  const opening =
    query.length > 8
      ? `On your question — here's how I'd play today.`
      : `Here's how I'd coach today based on where you're at.`;

  const coachMessage = [
    opening,
    '',
    workoutRec,
    cardioRec !== workoutRec ? cardioRec : '',
    recoveryRec,
    '',
    `Nutrition: ${today.calories.eaten}/${today.calories.target} kcal eaten (${today.calories.remaining} left), ${today.protein.eaten}/${today.protein.target}g protein (${today.protein.remaining}g left).`,
    rulesResult.warnings.length ? `\nWatch for: ${rulesResult.warnings.join('; ')}.` : '',
    memoryLine ? `\nCarrying forward: ${truncate(memoryLine, 140)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return baseOutput('coaching_recommendation', coachMessage, context, [
    `calories_remaining:${today.calories.remaining}`,
    `protein_remaining:${today.protein.remaining}`,
  ]);
}

function baseOutput(
  responseType: string,
  coachMessage: string,
  context: ContextPacket,
  numbersCited: string[]
): CoachRecommendation {
  return {
    responseType,
    headline: coachMessage.split('\n')[0]?.slice(0, 120) ?? 'Coaching',
    coachMessage,
    recommendation: { verdict: context.rulesResult.decision },
    rationaleBullets: [],
    tradeoffs: [],
    stopConditions:
      context.rulesResult.decision === 'blocked' ? ['Stop on sharp pain'] : [],
    followUpQuestions: [],
    numbersCited:
      numbersCited.length > 0
        ? numbersCited
        : [
            `calories_remaining:${context.today.calories.remaining}`,
            `protein_remaining:${context.today.protein.remaining}`,
          ],
    confidence: context.confidence.overall,
  };
}

function truncate(text: string, max: number): string {
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}
