import { ex } from './types';

/** Phase 1 — overhead pressing & shoulder isolation */
export const PUSH_SHOULDER_EXERCISES = [
  ex('overhead_press', 'Overhead press', ['shoulders', 'triceps'], 'vertical_push', 'barbell', 2.5, [
    'overhead press',
    'ohp',
    'military press',
    'strict press',
  ]),
  ex('push_press', 'Push press', ['shoulders', 'triceps'], 'vertical_push', 'barbell', 2.5, ['push press']),
  ex('dumbbell_shoulder_press', 'Dumbbell shoulder press', ['shoulders', 'triceps'], 'vertical_push', 'dumbbell', 2, [
    'dumbbell shoulder press',
    'db shoulder press',
    'db ohp',
    'seated dumbbell press',
  ]),
  ex('arnold_press', 'Arnold press', ['shoulders', 'triceps'], 'vertical_push', 'dumbbell', 2, ['arnold press']),
  ex('landmine_press', 'Landmine press', ['shoulders', 'chest'], 'vertical_push', 'barbell', 2, [
    'landmine press',
  ]),
  ex('machine_shoulder_press', 'Machine shoulder press', ['shoulders', 'triceps'], 'vertical_push', 'machine', 1.5, [
    'machine shoulder press',
    'shoulder press machine',
  ]),
  ex('lateral_raise', 'Lateral raise', ['shoulders'], 'isolation', 'dumbbell', 1, [
    'lateral raise',
    'side raise',
    'lateral raises',
    'db lateral raise',
  ]),
  ex('cable_lateral_raise', 'Cable lateral raise', ['shoulders'], 'isolation', 'cable', 1, [
    'cable lateral raise',
  ]),
  ex('front_raise', 'Front raise', ['shoulders'], 'isolation', 'dumbbell', 1, ['front raise', 'front raises']),
  ex('rear_delt_fly', 'Rear delt fly', ['shoulders', 'back'], 'isolation', 'dumbbell', 1, [
    'rear delt fly',
    'reverse fly',
    'bent over rear delt fly',
    'rear delt raise',
  ]),
  ex('face_pull', 'Face pull', ['shoulders', 'back'], 'pull', 'cable', 1, ['face pull', 'face pulls']),
  ex('upright_row', 'Upright row', ['shoulders', 'traps'], 'pull', 'barbell', 1.5, ['upright row']),
  ex('shrug', 'Shrug', ['back', 'traps'], 'isolation', 'dumbbell', 1, [
    'shrug',
    'shrugs',
    'dumbbell shrug',
    'barbell shrug',
  ]),
];
