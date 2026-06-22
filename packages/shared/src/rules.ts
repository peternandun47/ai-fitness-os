import type { RuleAction } from './types';

export interface RuleDefinition {
  id: string;
  priority: number;
  category: string;
  condition: string;
  action: RuleAction;
  messageTemplate: string;
  blocks?: string[];
  caps?: string[];
}

export const RULES: RuleDefinition[] = [
  { id: 'N001', priority: 30, category: 'nutrition', condition: 'protein_remaining_gt_60_after_18h', action: 'WARN', messageTemplate: 'Low protein risk today: {protein_remaining}g still needed' },
  { id: 'N002', priority: 25, category: 'nutrition', condition: 'protein_below_50pct_by_20h', action: 'SUGGEST', messageTemplate: 'Protein rescue meal needed. Only {protein_eaten}g of {protein_target}g so far.' },
  { id: 'N003', priority: 25, category: 'nutrition', condition: 'high_fat_stack', action: 'WARN', messageTemplate: 'Fat intake high. Shift remaining calories to protein.' },
  { id: 'N004', priority: 20, category: 'nutrition', condition: 'weekly_calorie_overshoot', action: 'SUGGEST', messageTemplate: 'Weekly calories {weekly_avg} above target. Consider -100 to -150 kcal.' },
  { id: 'M001', priority: 90, category: 'soreness', condition: 'quads_gte_7_or_hamstrings_gte_7', action: 'BLOCK', messageTemplate: 'High leg DOMS. Avoid running and sprints.', blocks: ['running', 'sprints'] },
  { id: 'M002', priority: 85, category: 'soreness', condition: 'hip_flexors_gte_6_or_adductors_gte_5', action: 'CAP', messageTemplate: 'Hip/adductor soreness. Cap sport duration and avoid deep lunges.', caps: ['duration_30_min', 'avoid_lunges_dives', 'avoid_lateral_cuts'] },
  { id: 'M003', priority: 88, category: 'soreness', condition: 'calves_gte_6_or_achilles_pain_gte_4', action: 'BLOCK', messageTemplate: 'Calf/Achilles issue. No running or jumping.', blocks: ['running', 'jumping'] },
  { id: 'M004', priority: 70, category: 'soreness', condition: 'leg_doms_high_and_pickleball', action: 'CAP', messageTemplate: 'Leg DOMS high. Pickleball allowed with limits.', caps: ['duration_30_min', 'effort_60_70pct'] },
  { id: 'I001', priority: 95, category: 'injury', condition: 'wrist_surgery_active', action: 'BLOCK', messageTemplate: 'Active wrist restriction. No heavy gripping.', blocks: ['heavy_grip', 'heavy_deadlift', 'pullups'] },
  { id: 'I002', priority: 92, category: 'injury', condition: 'shoulder_laxity', action: 'BLOCK', messageTemplate: 'Shoulder laxity. Avoid behind-neck press and heavy dips.', blocks: ['behind_neck_press', 'heavy_dips', 'kipping'] },
  { id: 'I003', priority: 93, category: 'injury', condition: 'achilles_pain_gte_4', action: 'BLOCK', messageTemplate: 'Achilles pain ≥4/10. No running.', blocks: ['running'] },
  { id: 'R001', priority: 60, category: 'recovery', condition: 'poor_sleep_or_low_hrv', action: 'CAP', messageTemplate: 'Poor recovery. Cap RPE at 7.', caps: ['session_rpe_lte_7', 'technique_day'] },
  { id: 'R002', priority: 75, category: 'recovery', condition: 'recovery_band_poor', action: 'BLOCK', messageTemplate: 'Recovery poor. Rest or walk only.', blocks: ['high_volume_legs', 'high_intensity_cardio'] },
  { id: 'R003', priority: 55, category: 'recovery', condition: 'recovery_good_local_leg_sore', action: 'CAP', messageTemplate: 'Systemic recovery OK but local leg soreness limits activity', caps: ['sport_with_limits'] },
  { id: 'T001', priority: 40, category: 'intensity', condition: 'weekly_leg_volume_high', action: 'SUGGEST', messageTemplate: 'Leg volume high. Reduce next leg day volume ~20%.' },
  { id: 'T002', priority: 65, category: 'intensity', condition: 'overreach_pattern', action: 'SUGGEST', messageTemplate: '3+ hard sessions in 5 days with poor recovery. Deload suggested.' },
  { id: 'F001', priority: 35, category: 'food', condition: 'leg_day_weight_falling', action: 'SUGGEST', messageTemplate: 'Weight falling on leg days with good protein. Consider +150 kcal.' },
  { id: 'F002', priority: 30, category: 'food', condition: 'high_steps_underfed', action: 'SUGGEST', messageTemplate: 'High activity with under-target calories 2 days. +100 kcal.' },
  { id: 'REST001', priority: 100, category: 'rest', condition: 'achilles_pain_gte_6_or_acute_flare', action: 'BLOCK', messageTemplate: 'Rest only. Acute injury or severe pain.', blocks: ['all_training'] },
  { id: 'REST002', priority: 100, category: 'rest', condition: 'illness_flag', action: 'BLOCK', messageTemplate: 'Illness reported. Rest only.', blocks: ['all_training'] },
];

export const MUSCLE_GROUPS = [
  'quads', 'hamstrings', 'glutes', 'calves', 'hip_flexors', 'adductors',
  'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core', 'achilles',
];

export const ACTIVITY_RISK_MAP: Record<string, { muscles: string[]; impact: 'high' | 'medium' | 'low' }> = {
  pickleball: { muscles: ['quads', 'hip_flexors', 'adductors', 'calves', 'achilles'], impact: 'high' },
  running: { muscles: ['quads', 'hamstrings', 'calves', 'achilles', 'hip_flexors'], impact: 'high' },
  walking: { muscles: ['calves'], impact: 'low' },
  squat: { muscles: ['quads', 'glutes', 'hamstrings'], impact: 'high' },
  cycling: { muscles: ['quads'], impact: 'low' },
  swimming: { muscles: [], impact: 'low' },
};

export const EXERCISE_CANONICAL: Record<string, { id: string; muscles: string[]; fatigueWeight: number }> = {
  squat: { id: 'barbell_squat', muscles: ['quads', 'glutes'], fatigueWeight: 3 },
  'back squat': { id: 'barbell_squat', muscles: ['quads', 'glutes'], fatigueWeight: 3 },
  'leg press': { id: 'leg_press', muscles: ['quads', 'glutes'], fatigueWeight: 2 },
  'walking lunge': { id: 'walking_lunge', muscles: ['quads', 'glutes', 'hip_flexors'], fatigueWeight: 2 },
  'calf raise': { id: 'calf_raise', muscles: ['calves'], fatigueWeight: 1 },
  deadlift: { id: 'deadlift', muscles: ['hamstrings', 'glutes', 'back'], fatigueWeight: 3 },
  'bench press': { id: 'bench_press', muscles: ['chest', 'triceps'], fatigueWeight: 2 },
  'overhead press': { id: 'overhead_press', muscles: ['shoulders', 'triceps'], fatigueWeight: 2 },
  'pull up': { id: 'pull_up', muscles: ['back', 'biceps'], fatigueWeight: 2 },
  'lat pulldown': { id: 'lat_pulldown', muscles: ['back', 'biceps'], fatigueWeight: 1.5 },
  dip: { id: 'dip', muscles: ['chest', 'triceps', 'shoulders'], fatigueWeight: 2 },
};
