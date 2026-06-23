import type { CardioSnapshot, CoachBrief, ContextPacket, SorenessMap } from '@ai-fitness-os/shared';
import type { RecommendationInput } from './recommendation-engine';
import { formatCardioSessionForLlm } from './cardio-context';

function formatSoreness(map: SorenessMap): string {
  const entries = Object.entries(map).filter(([, v]) => v > 0);
  if (!entries.length) return 'No soreness logged today.';
  return entries.map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}/10`).join(', ');
}

function formatStravaBrief(cardio: CardioSnapshot | null | undefined): string | null {
  if (!cardio?.connected) return null;

  const lines: string[] = [
    `Connected. Last sync: ${cardio.lastSyncAt ?? 'unknown'}.`,
    `7-day unique cardio: ${cardio.weeklyMinutes} min | run ${cardio.weeklyDistanceKm.run} km | ride ${cardio.weeklyDistanceKm.ride} km | swim ${cardio.weeklyDistanceKm.swim} km`,
  ];

  if (cardio.weeklyAvgHr != null) lines.push(`Weighted avg HR: ${cardio.weeklyAvgHr} bpm`);
  if (cardio.hardSessionDays7d > 0) lines.push(`Hard cardio days (7d): ${cardio.hardSessionDays7d}`);
  if (cardio.overlapMinutesWithWhoop && cardio.overlapMinutesWithWhoop > 0) {
    lines.push(
      `${cardio.overlapMinutesWithWhoop} min overlaps WHOOP strain/workouts (excluded from load totals)`
    );
  }
  if (cardio.hoursSinceLastHardCardio != null) {
    lines.push(`Hours since last hard cardio: ${cardio.hoursSinceLastHardCardio}`);
  }

  if (cardio.todaySessions.length) {
    lines.push('Today:');
    for (const s of cardio.todaySessions) lines.push(`  - ${formatCardioSessionForLlm(s)}`);
  }

  if (cardio.weekSessions.length) {
    lines.push('Recent sessions (newest first):');
    for (const s of cardio.weekSessions.slice(0, 8)) {
      lines.push(`  - ${formatCardioSessionForLlm(s)}`);
    }
    if (cardio.weekSessions.length > 8) {
      lines.push(`  - …and ${cardio.weekSessions.length - 8} more this week`);
    }
  } else {
    lines.push('No Strava activities in the last 7 days.');
  }

  return lines.join('\n');
}

function formatWhoopBrief(input: RecommendationInput): string | null {
  if (!input.whoopConnected) return null;

  const lines: string[] = [];
  if (input.whoopRecoveryPct != null) lines.push(`Recovery: ${Math.round(input.whoopRecoveryPct)}%`);
  if (input.whoopStrainToday != null) lines.push(`Strain today: ${input.whoopStrainToday}`);
  if (input.whoopStrain7dAvg != null) lines.push(`Strain 7d avg: ${input.whoopStrain7dAvg}`);
  if (input.whoopSleepScore != null) lines.push(`Sleep score: ${Math.round(input.whoopSleepScore)}%`);
  if (input.sleepHours != null) lines.push(`Sleep hours: ${input.sleepHours}`);
  if (input.hrvMs != null) lines.push(`HRV (RMSSD): ${Math.round(input.hrvMs)} ms`);
  if (input.hrvVsBaselinePct != null) lines.push(`HRV vs baseline: ${input.hrvVsBaselinePct}%`);
  if (input.restingHr != null) lines.push(`Resting HR: ${Math.round(input.restingHr)} bpm`);
  if (input.whoopActiveCalories != null) lines.push(`Active burn: ${input.whoopActiveCalories} kcal`);

  const whoopWeek = input.whoopWeek ?? [];
  if (whoopWeek.length > 1) {
    const recoveries = whoopWeek
      .filter((d) => d.recoveryScore != null)
      .map((d) => `${d.metricDate}: ${Math.round(Number(d.recoveryScore))}%`)
      .slice(0, 7);
    if (recoveries.length) lines.push(`Recovery trend: ${recoveries.join(', ')}`);
  }

  const cardio = input.cardio;
  if (cardio?.connected && input.stravaConnected) {
    lines.push('WHOOP handles recovery/strain; Strava handles cardio detail (deduped when both see the same session).');
  }

  return lines.length ? lines.join('\n') : 'WHOOP connected but no metrics synced for today.';
}

export function buildCoachBrief(
  input: ContextPacketInputLite,
  rec: {
    workoutRecommendation: string;
    cardioRecommendation: string;
    recoveryRecommendation: string;
    nutrition: { caloriesEaten: number; caloriesTarget: number; caloriesRemaining: number; proteinEaten: number; proteinTarget: number; proteinRemaining: number };
    rules: { decision: string; hardBlocks: string[]; softCaps: string[]; warnings: string[] };
  }
): CoachBrief {
  const cardio = input.recommendationInput.cardio;
  const citeableNumbers: Record<string, string | number | null> = {
    calories_eaten: rec.nutrition.caloriesEaten,
    calories_target: rec.nutrition.caloriesTarget,
    calories_remaining: rec.nutrition.caloriesRemaining,
    protein_eaten: rec.nutrition.proteinEaten,
    protein_target: rec.nutrition.proteinTarget,
    protein_remaining: rec.nutrition.proteinRemaining,
    weekly_hard_sessions: input.recommendationInput.weeklyHardSessions,
  };

  const ri = input.recommendationInput;
  if (ri.whoopRecoveryPct != null) citeableNumbers.whoop_recovery_pct = Math.round(ri.whoopRecoveryPct);
  if (ri.whoopStrainToday != null) citeableNumbers.whoop_strain = ri.whoopStrainToday;
  if (ri.whoopStrain7dAvg != null) citeableNumbers.whoop_strain_7d_avg = ri.whoopStrain7dAvg;
  if (ri.whoopSleepScore != null) citeableNumbers.whoop_sleep_score = Math.round(ri.whoopSleepScore);
  if (ri.hrvMs != null) citeableNumbers.hrv_ms = Math.round(ri.hrvMs);
  if (ri.restingHr != null) citeableNumbers.resting_hr = Math.round(ri.restingHr);
  if (ri.whoopActiveCalories != null) citeableNumbers.active_calories = ri.whoopActiveCalories;
  if (cardio?.connected) {
    citeableNumbers.weekly_cardio_minutes = cardio.weeklyMinutes;
    citeableNumbers.weekly_run_km = cardio.weeklyDistanceKm.run;
    citeableNumbers.weekly_ride_km = cardio.weeklyDistanceKm.ride;
    citeableNumbers.strava_hard_days_7d = cardio.hardSessionDays7d;
    if (cardio.overlapMinutesWithWhoop) citeableNumbers.strava_whoop_overlap_min = cardio.overlapMinutesWithWhoop;
    if (cardio.weeklyAvgHr != null) citeableNumbers.strava_weekly_avg_hr = cardio.weeklyAvgHr;
  }

  const trainingBits = [
    `Recovery band: ${ri.recoveryBand}`,
    `Weekly hard days (deduped WHOOP+Strava): ${ri.weeklyHardSessions}`,
  ];
  if (ri.yesterdayWorkoutType) trainingBits.push(`Yesterday workout type: ${ri.yesterdayWorkoutType}`);
  if (cardio?.connected) trainingBits.push(`Unique weekly cardio minutes: ${cardio.weeklyMinutes}`);

  const injuryText =
    ri.injuries.length === 0
      ? 'No active injuries logged.'
      : ri.injuries.map((i) => `${i.bodyArea} (${i.status})`).join(', ');

  return {
    userQuestion: input.userQuery,
    requestType: input.requestType,
    activity: input.activity,
    nutrition: `Eaten ${rec.nutrition.caloriesEaten}/${rec.nutrition.caloriesTarget} kcal (${rec.nutrition.caloriesRemaining} left). Protein ${rec.nutrition.proteinEaten}/${rec.nutrition.proteinTarget}g (${rec.nutrition.proteinRemaining}g left).`,
    whoop: formatWhoopBrief(ri),
    strava: formatStravaBrief(cardio),
    trainingLoad: trainingBits.join('\n'),
    soreness: formatSoreness(ri.soreness),
    injuries: injuryText,
    rulesVerdict: `Decision: ${rec.rules.decision}. Blocks: ${rec.rules.hardBlocks.join(', ') || 'none'}. Caps: ${rec.rules.softCaps.join(', ') || 'none'}. Warnings: ${rec.rules.warnings.join('; ') || 'none'}.`,
    precomputedAdvice: {
      workout: rec.workoutRecommendation,
      cardio: rec.cardioRecommendation,
      recovery: rec.recoveryRecommendation,
    },
    citeableNumbers,
    memoryContext: input.memoryContext,
    recentChat: input.recentChat,
  };
}

export interface ContextPacketInputLite {
  userQuery: string;
  requestType: string;
  activity?: string;
  recommendationInput: RecommendationInput;
  memoryContext?: string;
  recentChat?: string;
}

/** Readable user message for the coach LLM — structured sections, not a raw DB dump. */
export function buildCoachLlmUserMessage(context: ContextPacket): string {
  const b = context.coachBrief;
  const sections = [
    '## User question',
    b.userQuestion,
    `(intent: ${b.requestType}${b.activity ? `, activity: ${b.activity}` : ''})`,
    '',
    '## Nutrition',
    b.nutrition,
    '',
    '## WHOOP',
    b.whoop ?? 'Not connected.',
    '',
    '## Strava cardio',
    b.strava ?? 'Not connected.',
    '',
    '## Training load',
    b.trainingLoad,
    '',
    '## Soreness',
    b.soreness,
    '',
    '## Injuries',
    b.injuries,
    '',
    '## Rules engine (must respect)',
    b.rulesVerdict,
    '',
    '## Pre-computed recommendations (prefer these; do not recalculate)',
    `Workout: ${b.precomputedAdvice.workout}`,
    `Cardio: ${b.precomputedAdvice.cardio}`,
    `Recovery: ${b.precomputedAdvice.recovery}`,
    '',
    '## Citeable numbers (numbers_cited must use ONLY these key:value pairs)',
    ...Object.entries(b.citeableNumbers).map(([k, v]) => `${k}: ${v}`),
  ];

  if (b.memoryContext) {
    sections.push('', '## Athlete memory (week-over-week — update via memory_updates when needed)', b.memoryContext);
  }

  if (b.recentChat) {
    sections.push('', '## Recent chat (continuity)', b.recentChat);
  }

  return sections.join('\n');
}

/** Readable weekly metrics brief for LLM (not raw JSON). */
export function buildWeeklyLlmContext(metrics: Record<string, unknown>): string {
  const citeable: Record<string, string | number | null> = {
    weight_delta_kg: metrics.weightDeltaKg as number | null,
    weekly_calorie_avg: metrics.weeklyCalorieAvg as number | null,
    calorie_target_avg: metrics.calorieTargetAvg as number | null,
    protein_hit_rate: metrics.proteinHitRate as number | null,
    protein_hit_days: metrics.proteinHitDays as number | null,
    whoop_recovery_avg: metrics.whoopRecoveryAvg as number | null,
    whoop_strain_avg: metrics.whoopStrainAvg as number | null,
    whoop_sleep_hours_avg: metrics.whoopSleepHoursAvg as number | null,
    whoop_hard_session_days: metrics.whoopHardSessionDays as number | null,
    phase_signal: (metrics.phaseSignal as string | null) ?? null,
  };

  const lines = [
    '## Week metrics',
    `Weight change: ${metrics.weightDeltaKg ?? 'N/A'} kg`,
    `Avg daily calories: ${metrics.weeklyCalorieAvg ?? 'N/A'} (target ${metrics.calorieTargetAvg ?? 'N/A'})`,
    `Protein hit rate: ${metrics.proteinHitRate ?? 'N/A'}% (${metrics.proteinHitDays ?? 0} days)`,
    '',
    '## WHOOP (if present)',
    metrics.whoopRecoveryAvg != null ? `Recovery avg: ${metrics.whoopRecoveryAvg}%` : 'Recovery avg: N/A',
    metrics.whoopStrainAvg != null ? `Strain avg: ${metrics.whoopStrainAvg}` : 'Strain avg: N/A',
    metrics.whoopSleepHoursAvg != null ? `Sleep avg: ${metrics.whoopSleepHoursAvg} h` : 'Sleep avg: N/A',
    metrics.whoopHardSessionDays != null ? `High-strain days: ${metrics.whoopHardSessionDays}` : '',
    '',
    '## Phase signal',
    String(metrics.phaseSignal ?? 'unknown'),
    '',
    '## Citeable numbers (numbers_cited must use these key:value pairs only)',
    ...Object.entries(citeable).map(([k, v]) => `${k}: ${v}`),
  ];

  return lines.filter(Boolean).join('\n');
}
