import { ex } from './types';

/** Phase 1 — squat & lunge patterns */
export const SQUAT_LUNGE_EXERCISES = [
  ex('back_squat', 'Back squat', ['quads', 'glutes'], 'squat', 'barbell', 3, [
    'back squat',
    'barbell squat',
    'bb squat',
    'low bar squat',
  ]),
  ex('front_squat', 'Front squat', ['quads', 'core'], 'squat', 'barbell', 3, ['front squat', 'fs']),
  ex('goblet_squat', 'Goblet squat', ['quads', 'glutes'], 'squat', 'dumbbell', 2, ['goblet squat']),
  ex('bodyweight_squat', 'Bodyweight squat', ['quads', 'glutes'], 'squat', 'bodyweight', 1.5, [
    'bodyweight squat',
    'air squat',
    'bw squat',
  ]),
  ex('box_squat', 'Box squat', ['quads', 'glutes'], 'squat', 'barbell', 2.5, ['box squat']),
  ex('pause_squat', 'Pause squat', ['quads', 'glutes'], 'squat', 'barbell', 3, ['pause squat']),
  ex('safety_bar_squat', 'Safety bar squat', ['quads', 'glutes'], 'squat', 'barbell', 2.5, [
    'safety bar squat',
    'ssb squat',
  ]),
  ex('hack_squat', 'Hack squat', ['quads', 'glutes'], 'squat', 'machine', 2.5, ['hack squat']),
  ex('leg_press', 'Leg press', ['quads', 'glutes'], 'squat', 'machine', 2, ['leg press', 'legpress']),
  ex('belt_squat', 'Belt squat', ['quads', 'glutes'], 'squat', 'machine', 2, ['belt squat']),
  ex('bulgarian_split_squat', 'Bulgarian split squat', ['quads', 'glutes'], 'lunge', 'dumbbell', 2, [
    'bulgarian split squat',
    'bss',
    'rear foot elevated split squat',
    'rfess',
  ]),
  ex('walking_lunge', 'Walking lunge', ['quads', 'glutes', 'hip_flexors'], 'lunge', 'dumbbell', 2, [
    'walking lunge',
    'walking lunges',
  ]),
  ex('reverse_lunge', 'Reverse lunge', ['quads', 'glutes'], 'lunge', 'dumbbell', 2, [
    'reverse lunge',
    'reverse lunges',
  ]),
  ex('stationary_lunge', 'Stationary lunge', ['quads', 'glutes'], 'lunge', 'dumbbell', 2, [
    'stationary lunge',
    'static lunge',
  ]),
  ex('step_up', 'Step-up', ['quads', 'glutes'], 'lunge', 'dumbbell', 2, ['step up', 'step-up', 'step ups']),
  ex('lateral_lunge', 'Lateral lunge', ['quads', 'glutes', 'adductors'], 'lunge', 'dumbbell', 1.5, [
    'lateral lunge',
    'side lunge',
  ]),
];
