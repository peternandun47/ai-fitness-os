import { ex } from './types';

/** Phase 1 — rows, pulldowns, pull-ups */
export const PULL_BACK_EXERCISES = [
  ex('pull_up', 'Pull-up', ['back', 'biceps'], 'vertical_pull', 'bodyweight', 2, [
    'pull up',
    'pull-up',
    'pullup',
    'pull ups',
  ]),
  ex('chin_up', 'Chin-up', ['back', 'biceps'], 'vertical_pull', 'bodyweight', 2, ['chin up', 'chin-up', 'chinup']),
  ex('lat_pulldown', 'Lat pulldown', ['back', 'biceps'], 'vertical_pull', 'cable', 1.5, [
    'lat pulldown',
    'lat pull down',
    'pulldown',
    'wide grip pulldown',
  ]),
  ex('neutral_grip_pulldown', 'Neutral-grip pulldown', ['back', 'biceps'], 'vertical_pull', 'cable', 1.5, [
    'neutral grip pulldown',
    'v-bar pulldown',
  ]),
  ex('straight_arm_pulldown', 'Straight-arm pulldown', ['back'], 'vertical_pull', 'cable', 1, [
    'straight arm pulldown',
    'straight-arm pulldown',
  ]),
  ex('barbell_row', 'Barbell row', ['back', 'biceps'], 'horizontal_pull', 'barbell', 2.5, [
    'barbell row',
    'bent over row',
    'bb row',
  ]),
  ex('pendlay_row', 'Pendlay row', ['back', 'biceps'], 'horizontal_pull', 'barbell', 2.5, ['pendlay row']),
  ex('dumbbell_row', 'Dumbbell row', ['back', 'biceps'], 'horizontal_pull', 'dumbbell', 2, [
    'dumbbell row',
    'db row',
    'one arm row',
    'single arm row',
  ]),
  ex('chest_supported_row', 'Chest-supported row', ['back', 'biceps'], 'horizontal_pull', 'machine', 1.5, [
    'chest supported row',
    'seal row',
    'incline dumbbell row',
  ]),
  ex('cable_row', 'Cable row', ['back', 'biceps'], 'horizontal_pull', 'cable', 1.5, [
    'cable row',
    'seated cable row',
  ]),
  ex('t_bar_row', 'T-bar row', ['back', 'biceps'], 'horizontal_pull', 'barbell', 2, ['t bar row', 't-bar row']),
  ex('machine_row', 'Machine row', ['back', 'biceps'], 'horizontal_pull', 'machine', 1.5, [
    'machine row',
    'plate loaded row',
  ]),
  ex('pull_over', 'Pullover', ['back', 'chest'], 'vertical_pull', 'dumbbell', 1.5, [
    'pullover',
    'dumbbell pullover',
    'db pullover',
  ]),
];
