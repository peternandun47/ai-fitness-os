import { ex } from './types';

/** Phase 4 — barbell olympic lifts */
export const OLYMPIC_LIFTS_EXERCISES = [
  ex('power_clean', 'Power clean', ['glutes', 'hamstrings', 'back', 'shoulders'], 'olympic', 'barbell', 3, [
    'power clean',
  ]),
  ex('hang_clean', 'Hang clean', ['glutes', 'hamstrings', 'back', 'shoulders'], 'olympic', 'barbell', 3, [
    'hang clean',
    'hang squat clean',
  ]),
  ex('squat_clean', 'Squat clean', ['glutes', 'hamstrings', 'quads', 'back'], 'olympic', 'barbell', 3, [
    'squat clean',
    'full clean',
    'clean and catch',
  ]),
  ex('power_snatch', 'Power snatch', ['glutes', 'hamstrings', 'back', 'shoulders'], 'olympic', 'barbell', 3, [
    'power snatch',
    'hang power snatch',
  ]),
  ex('hang_snatch', 'Hang snatch', ['glutes', 'hamstrings', 'back', 'shoulders'], 'olympic', 'barbell', 3, [
    'hang snatch',
    'hang squat snatch',
  ]),
  ex('push_jerk', 'Push jerk', ['shoulders', 'triceps', 'legs'], 'olympic', 'barbell', 2.5, [
    'push jerk',
    'jerk',
    'split jerk',
  ]),
  ex('push_press_barbell', 'Barbell push press', ['shoulders', 'triceps', 'legs'], 'vertical_push', 'barbell', 2.5, [
    'barbell push press',
    'bb push press',
  ]),
  ex('snatch_grip_deadlift', 'Snatch-grip deadlift', ['hamstrings', 'glutes', 'back'], 'hinge', 'barbell', 2.5, [
    'snatch grip deadlift',
    'snatch-grip deadlift',
    'wide grip deadlift',
  ]),
  ex('clean_pull', 'Clean pull', ['glutes', 'hamstrings', 'back'], 'olympic', 'barbell', 2, [
    'clean pull',
    'hang clean pull',
  ]),
  ex('snatch_pull', 'Snatch pull', ['glutes', 'hamstrings', 'back'], 'olympic', 'barbell', 2, [
    'snatch pull',
    'hang snatch pull',
  ]),
];
