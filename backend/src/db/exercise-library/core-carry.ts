import { ex } from './types';

/** Phase 1 — core & carries */
export const CORE_CARRY_EXERCISES = [
  ex('plank', 'Plank', ['core'], 'core', 'bodyweight', 1, ['plank', 'planks', 'front plank']),
  ex('side_plank', 'Side plank', ['core'], 'core', 'bodyweight', 1, ['side plank']),
  ex('cable_crunch', 'Cable crunch', ['core'], 'core', 'cable', 1, ['cable crunch']),
  ex('hanging_leg_raise', 'Hanging leg raise', ['core'], 'core', 'bodyweight', 1.5, [
    'hanging leg raise',
    'hanging knee raise',
  ]),
  ex('ab_wheel_rollout', 'Ab wheel rollout', ['core'], 'core', 'bodyweight', 1.5, [
    'ab wheel',
    'ab rollout',
    'rollout',
  ]),
  ex('dead_bug', 'Dead bug', ['core'], 'core', 'bodyweight', 1, ['dead bug']),
  ex('pallof_press', 'Pallof press', ['core'], 'core', 'cable', 1, ['pallof press', 'anti rotation press']),
  ex('russian_twist', 'Russian twist', ['core'], 'core', 'bodyweight', 1, ['russian twist']),
  ex('farmer_carry', 'Farmer carry', ['core', 'back', 'forearms', 'traps'], 'carry', 'dumbbell', 2, [
    'farmer carry',
    'farmers walk',
    'farmer walk',
    'farmers carry',
    'trap bar carry',
  ]),
  ex('suitcase_carry', 'Suitcase carry', ['core'], 'carry', 'dumbbell', 1.5, ['suitcase carry']),
];
