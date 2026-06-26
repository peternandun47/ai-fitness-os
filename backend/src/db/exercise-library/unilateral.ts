import { ex } from './types';

/** Phase 3 — unilateral & landmine variants */
export const UNILATERAL_EXERCISES = [
  ex('single_arm_dumbbell_press', 'Single-arm dumbbell press', ['chest', 'triceps', 'core'], 'horizontal_push', 'dumbbell', 1.5, [
    'single arm dumbbell press',
    'one arm db press',
    'unilateral bench press',
  ]),
  ex('single_arm_overhead_press', 'Single-arm overhead press', ['shoulders', 'triceps', 'core'], 'vertical_push', 'dumbbell', 2, [
    'single arm overhead press',
    'one arm ohp',
    'single arm shoulder press',
  ]),
  ex('single_arm_landmine_press', 'Single-arm landmine press', ['shoulders', 'chest', 'core'], 'vertical_push', 'barbell', 2, [
    'single arm landmine press',
    'one arm landmine press',
  ]),
  ex('landmine_row', 'Landmine row', ['back', 'biceps'], 'horizontal_pull', 'barbell', 2, [
    'landmine row',
    'meadows row',
    't-bar landmine row',
  ]),
  ex('landmine_squat', 'Landmine squat', ['quads', 'glutes'], 'squat', 'barbell', 2, [
    'landmine squat',
    'landmine goblet squat',
  ]),
  ex('landmine_rdl', 'Landmine RDL', ['hamstrings', 'glutes'], 'hinge', 'barbell', 1.5, [
    'landmine rdl',
    'landmine romanian deadlift',
  ]),
  ex('single_arm_cable_chest_press', 'Single-arm cable chest press', ['chest', 'triceps'], 'horizontal_push', 'cable', 1.5, [
    'single arm cable chest press',
    'one arm cable press',
  ]),
  ex('single_arm_lat_pulldown', 'Single-arm lat pulldown', ['back', 'biceps'], 'vertical_pull', 'cable', 1.5, [
    'single arm lat pulldown',
    'one arm pulldown',
    'unilateral lat pulldown',
  ]),
  ex('single_arm_dumbbell_row', 'Single-arm dumbbell row', ['back', 'biceps'], 'horizontal_pull', 'dumbbell', 1.5, [
    'single arm dumbbell row',
    'one arm dumbbell row',
    'kroc row',
  ]),
  ex('single_leg_rdl_dumbbell', 'Single-leg dumbbell RDL', ['hamstrings', 'glutes'], 'hinge', 'dumbbell', 1.5, [
    'single leg dumbbell rdl',
    'single leg stiff leg deadlift',
  ]),
  ex('single_leg_hip_thrust', 'Single-leg hip thrust', ['glutes', 'hamstrings'], 'hinge', 'barbell', 1.5, [
    'single leg hip thrust',
    'unilateral hip thrust',
  ]),
  ex('pistol_squat', 'Pistol squat', ['quads', 'glutes'], 'squat', 'bodyweight', 2, [
    'pistol squat',
    'single leg squat',
    'one leg squat',
  ]),
  ex('cossack_squat', 'Cossack squat', ['quads', 'glutes', 'adductors'], 'squat', 'bodyweight', 1.5, [
    'cossack squat',
    'side squat',
  ]),
  ex('offset_farmers_carry', 'Offset farmer carry', ['core', 'traps', 'forearms'], 'carry', 'dumbbell', 1.5, [
    'offset farmer carry',
    'single arm farmer walk',
  ]),
];
