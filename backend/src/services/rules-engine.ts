import type { RuleResult, SorenessMap, InjuryConstraint, RecoveryBand } from '@ai-fitness-os/shared';
import { ACTIVITY_RISK_MAP } from '@ai-fitness-os/shared';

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

export function evaluateRules(input: RulesInput): RuleResult {
  const hardBlocks: string[] = [];
  const softCaps: string[] = [];
  const warnings: string[] = [];
  const suggestions: string[] = [];
  const rulesFired: string[] = [];

  const quads = getSoreness(input.soreness, 'quads');
  const hamstrings = getSoreness(input.soreness, 'hamstrings');
  const hipFlexors = getSoreness(input.soreness, 'hip_flexors');
  const adductors = getSoreness(input.soreness, 'adductors');
  const calves = getSoreness(input.soreness, 'calves');
  const achilles = Math.max(getSoreness(input.soreness, 'achilles'), input.achillesPain);

  const activity = input.activity?.toLowerCase() ?? '';
  const activityInfo = ACTIVITY_RISK_MAP[activity];
  const whoopRecoveryPct = input.whoopRecoveryPct ?? null;
  const whoopStrainToday = input.whoopStrainToday ?? null;

  // REST rules (priority 100)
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

  // Injury rules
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

  // Soreness / DOMS
  if (quads >= 7 || hamstrings >= 7) {
    rulesFired.push('M001');
    hardBlocks.push('running', 'sprints');
  }

  if (hipFlexors >= 6 || adductors >= 5) {
    rulesFired.push('M002');
    softCaps.push('duration_30_min', 'avoid_lunges_dives', 'avoid_lateral_cuts');
  }

  if (calves >= 6 || achilles >= 4) {
    if (!rulesFired.includes('I003')) rulesFired.push('M003');
    hardBlocks.push('running', 'jumping');
  }

  // Activity-specific
  if (activity === 'pickleball' && (quads >= 6 || hipFlexors >= 5 || input.legDomsHigh)) {
    rulesFired.push('M004');
    softCaps.push('duration_30_min', 'effort_60_70pct', 'avoid_lunges_dives');
  }

  if (activityInfo?.impact === 'high') {
    for (const block of hardBlocks) {
      if (['running', 'pickleball', 'sprints', 'jumping'].includes(block)) {
        // already blocked
      }
    }
  }

  // Recovery
  if (whoopRecoveryPct != null && whoopRecoveryPct < 34) {
    rulesFired.push('R004');
    hardBlocks.push('high_volume_legs', 'high_intensity_cardio', 'pickleball');
    softCaps.push('session_rpe_lte_7');
  } else if (input.recoveryBand === 'poor') {
    rulesFired.push('R002');
    hardBlocks.push('high_volume_legs', 'high_intensity_cardio');
  } else if (
    (input.sleepHours != null && input.sleepHours < 6) ||
    (input.hrvVsBaselinePct != null && input.hrvVsBaselinePct < -15)
  ) {
    rulesFired.push('R001');
    softCaps.push('session_rpe_lte_7', 'technique_day');
  } else if (input.recoveryBand === 'good' && (quads >= 6 || hamstrings >= 6)) {
    rulesFired.push('R003');
    softCaps.push('sport_with_limits');
  }

  if (whoopStrainToday != null && whoopStrainToday >= 17) {
    rulesFired.push('T003');
    softCaps.push('session_rpe_lte_6', 'duration_30_min');
    suggestions.push(`High WHOOP strain (${whoopStrainToday.toFixed(1)}). Ease off intensity tomorrow.`);
  }

  if (input.hoursSinceHardCardio != null && input.hoursSinceHardCardio < 18 && activityIncludes(activity, 'running')) {
    if (!input.whoopCapturedRecentHardLoad) {
      rulesFired.push('C001');
      softCaps.push('duration_30_min', 'effort_60_70pct');
      warnings.push('Hard cardio in last 18h. Cap run intensity today.');
    }
  }

  if (
    input.weeklyCardioMinutes != null &&
    input.weeklyCardioMinutes >= 300 &&
    (input.recoveryBand === 'poor' || (whoopRecoveryPct != null && whoopRecoveryPct < 50))
  ) {
    rulesFired.push('C002');
    hardBlocks.push('high_intensity_cardio');
    suggestions.push(`Weekly cardio ${input.weeklyCardioMinutes} min with low recovery. Deload cardio.`);
  }

  if (input.recentHardRun && (quads >= 6 || hamstrings >= 6) && activityIncludes(activity, 'running')) {
    if (!input.whoopCapturedRecentHardLoad) {
      rulesFired.push('C003');
      softCaps.push('duration_30_min', 'effort_60_70pct');
      warnings.push('Recent hard run and leg soreness. Keep running easy today.');
    }
  }

  if (whoopRecoveryPct != null && whoopRecoveryPct < 50 && activity === 'pickleball') {
    rulesFired.push('M005');
    softCaps.push('duration_30_min', 'effort_60_70pct');
    warnings.push(`WHOOP recovery ${Math.round(whoopRecoveryPct)}%. Cap pickleball intensity.`);
  }

  // Nutrition
  if (input.proteinRemaining > 60 && input.hourOfDay >= 18) {
    rulesFired.push('N001');
    warnings.push(`Low protein risk: ${input.proteinRemaining}g still needed`);
  }

  if (input.proteinEaten < input.proteinTarget * 0.5 && input.hourOfDay >= 20) {
    rulesFired.push('N002');
    suggestions.push('Protein rescue meal needed tonight');
  }

  if (input.fatTarget > 0 && input.fatEaten > input.fatTarget * 0.85 && input.caloriesRemaining > 400) {
    rulesFired.push('N003');
    warnings.push('Fat intake high. Shift remaining calories to protein.');
  }

  if (
    input.weeklyCalorieAvg != null &&
    input.weeklyCalorieAvg > input.calorieTarget + 150 &&
    input.weightTrendKgPerWeek != null &&
    input.weightTrendKgPerWeek > 0.2
  ) {
    rulesFired.push('N004');
    suggestions.push('Weekly calories above target with rising weight. Consider -100 to -150 kcal.');
  }

  // Intensity
  if (input.weeklyLegVolumePercentile != null && input.weeklyLegVolumePercentile > 90) {
    rulesFired.push('T001');
    suggestions.push('Reduce next leg day volume ~20%');
  }

  if (input.weeklyHardSessions >= 3 && (input.recoveryBand === 'poor' || (whoopRecoveryPct != null && whoopRecoveryPct < 50))) {
    rulesFired.push('T002');
    suggestions.push('Deload suggested. 3+ hard strain days with low recovery.');
  }

  // Determine verdict
  let decision: RuleResult['decision'] = 'allowed';

  if (hardBlocks.includes('all_training')) {
    decision = 'rest_only';
  } else if (activity && hardBlocks.some((b) => activityIncludes(activity, b))) {
    decision = 'blocked';
  } else if (activity && (softCaps.length > 0 || warnings.length > 0)) {
    decision = 'allowed_with_limits';
  } else if (softCaps.length > 0) {
    decision = 'allowed_with_limits';
  }

  return buildResult(decision, hardBlocks, softCaps, warnings, suggestions, rulesFired);
}

function activityIncludes(activity: string, block: string): boolean {
  const map: Record<string, string[]> = {
    running: ['run', 'running', 'jog', 'sprint'],
    pickleball: ['pickleball'],
    sprints: ['sprint', 'sprints'],
    jumping: ['jump', 'jumping', 'plyo'],
    high_volume_legs: ['leg day', 'squat', 'legs'],
    high_intensity_cardio: ['run', 'hiit', 'sprint', 'pickleball'],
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
