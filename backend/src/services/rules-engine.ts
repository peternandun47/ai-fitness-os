import type { RuleResult, SorenessMap, InjuryConstraint, RecoveryBand } from '@ai-fitness-os/shared';

export interface RulesInput {
  activity?: string;
  soreness: SorenessMap;
  injuries: InjuryConstraint[];
  recoveryBand: RecoveryBand;
  sleepHours: number | null;
  hrvVsBaselinePct: number | null;
  proteinRemaining: number;
  proteinEaten: number;
  proteinTarget: number;
  fatEaten: number;
  fatTarget: number;
  caloriesRemaining: number;
  weeklyCalorieAvg: number | null;
  calorieTarget: number;
  weightTrendKgPerWeek: number | null;
  legDomsHigh: boolean;
  weeklyLegVolumePercentile: number | null;
  weeklyHardSessions: number;
  illnessFlag: boolean;
  hourOfDay: number;
  achillesPain: number;
  whoopRecoveryPct?: number | null;
  whoopStrainToday?: number | null;
  whoopStrain7dAvg?: number | null;
  restingHr?: number | null;
  hrvMs?: number | null;
  hoursSinceHardCardio?: number | null;
  weeklyCardioMinutes?: number | null;
  recentHardRun?: boolean;
  bothWearablesConnected?: boolean;
  whoopCapturedRecentHardLoad?: boolean;
}

function getSoreness(map: SorenessMap, key: string): number {
  return map[key] ?? 0;
}

function hasActiveInjury(injuries: InjuryConstraint[], area: string): boolean {
  return injuries.some((i) => i.bodyArea === area && i.status === 'active');
}

function hasMonitorInjury(injuries: InjuryConstraint[], area: string): boolean {
  return injuries.some((i) => i.bodyArea === area && (i.status === 'active' || i.status === 'monitor'));
}

/** Safety gates only — injuries, illness, WHOOP red. No nutrition nagging in the coach path. */
export function evaluateRules(input: RulesInput): RuleResult {
  const hardBlocks: string[] = [];
  const softCaps: string[] = [];
  const warnings: string[] = [];
  const suggestions: string[] = [];
  const rulesFired: string[] = [];

  const quads = getSoreness(input.soreness, 'quads');
  const hamstrings = getSoreness(input.soreness, 'hamstrings');
  const achilles = Math.max(getSoreness(input.soreness, 'achilles'), input.achillesPain);
  const activity = input.activity?.toLowerCase() ?? '';
  const whoopRecoveryPct = input.whoopRecoveryPct ?? null;
  const whoopStrainToday = input.whoopStrainToday ?? null;

  if (input.illnessFlag) {
    rulesFired.push('REST002');
    hardBlocks.push('all_training');
    return buildResult('rest_only', hardBlocks, softCaps, warnings, suggestions, rulesFired);
  }

  if (achilles >= 6) {
    rulesFired.push('REST001');
    hardBlocks.push('all_training');
    return buildResult('rest_only', hardBlocks, softCaps, warnings, suggestions, rulesFired);
  }

  if (hasActiveInjury(input.injuries, 'wrist')) {
    rulesFired.push('I001');
    hardBlocks.push('heavy_grip', 'heavy_deadlift', 'pullups');
  }

  if (hasMonitorInjury(input.injuries, 'shoulder')) {
    rulesFired.push('I002');
    hardBlocks.push('behind_neck_press', 'heavy_dips', 'kipping');
  }

  if (achilles >= 4) {
    rulesFired.push('I003');
    hardBlocks.push('running');
  }

  if (quads >= 7 || hamstrings >= 7) {
    rulesFired.push('M001');
    hardBlocks.push('running', 'sprints');
  }

  if (whoopRecoveryPct != null && whoopRecoveryPct < 34) {
    rulesFired.push('R004');
    hardBlocks.push('high_intensity_cardio');
    warnings.push(`WHOOP red (${Math.round(whoopRecoveryPct)}%). Recover today — easy movement only.`);
  }

  if (whoopStrainToday != null && whoopStrainToday >= 17) {
    rulesFired.push('T003');
    warnings.push(`Strain already ${whoopStrainToday.toFixed(1)} today. Don't stack more hard work.`);
  }

  // Activity clearance only — caps apply when asking about a specific session
  if (activity && whoopRecoveryPct != null && whoopRecoveryPct < 50) {
    rulesFired.push('M005');
    softCaps.push('effort_60_70pct');
    warnings.push(`WHOOP ${Math.round(whoopRecoveryPct)}%. Cap intensity if you play ${activity}.`);
  }

  let decision: RuleResult['decision'] = 'allowed';
  if (hardBlocks.includes('all_training')) {
    decision = 'rest_only';
  } else if (activity && hardBlocks.some((b) => activityIncludes(activity, b))) {
    decision = 'blocked';
  } else if (activity && softCaps.length > 0) {
    decision = 'allowed_with_limits';
  }

  return buildResult(decision, hardBlocks, softCaps, warnings, suggestions, rulesFired);
}

/** Nutrition hints for dashboards — not fed to training coach. */
export function evaluateNutritionHints(input: RulesInput): string[] {
  const hints: string[] = [];
  if (input.proteinRemaining > 60 && input.hourOfDay >= 18) {
    hints.push(`${input.proteinRemaining}g protein still to hit tonight`);
  }
  if (input.proteinEaten < input.proteinTarget * 0.5 && input.hourOfDay >= 20) {
    hints.push('Protein is behind — anchor the next meal');
  }
  return hints;
}

function activityIncludes(activity: string, block: string): boolean {
  const map: Record<string, string[]> = {
    running: ['run', 'running', 'jog', 'sprint'],
    pickleball: ['pickleball'],
    sprints: ['sprint', 'sprints'],
    jumping: ['jump', 'jumping', 'plyo'],
    high_volume_legs: ['leg day', 'squat', 'legs'],
    high_intensity_cardio: ['run', 'hiit', 'sprint', 'pickleball'],
    heavy_grip: ['deadlift', 'pull', 'grip'],
    pullups: ['pull up', 'pullup', 'chin'],
  };
  const keywords = map[block] ?? [block];
  return keywords.some((k) => activity.includes(k));
}

function buildResult(
  decision: RuleResult['decision'],
  hardBlocks: string[],
  softCaps: string[],
  warnings: string[],
  suggestions: string[],
  rulesFired: string[]
): RuleResult {
  return {
    decision,
    hardBlocks: [...new Set(hardBlocks)],
    softCaps: [...new Set(softCaps)],
    warnings: [...new Set(warnings)],
    suggestions: [...new Set(suggestions)],
    rulesFired,
  };
}

export function isActivityBlocked(activity: string, rules: RuleResult): boolean {
  return rules.decision === 'blocked' || rules.decision === 'rest_only';
}

export function formatHardStops(rules: RuleResult): string[] {
  const stops: string[] = [];
  if (rules.decision === 'rest_only') stops.push('No training — illness or acute pain');
  for (const b of rules.hardBlocks) {
    if (b === 'all_training') continue;
    stops.push(`Avoid: ${b.replace(/_/g, ' ')}`);
  }
  for (const w of rules.warnings) stops.push(w);
  return stops;
}
