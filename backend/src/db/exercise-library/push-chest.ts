import { ex } from './types';

/** Phase 1 — horizontal & incline pressing, chest isolation */
export const PUSH_CHEST_EXERCISES = [
  ex('bench_press', 'Bench press', ['chest', 'triceps'], 'horizontal_push', 'barbell', 2.5, [
    'bench press',
    'bench',
    'flat bench',
    'bb bench',
  ]),
  ex('close_grip_bench_press', 'Close-grip bench press', ['triceps', 'chest'], 'horizontal_push', 'barbell', 2, [
    'close grip bench',
    'close-grip bench press',
    'cgbp',
  ]),
  ex('incline_bench_press', 'Incline bench press', ['chest', 'shoulders', 'triceps'], 'horizontal_push', 'barbell', 2.5, [
    'incline bench press',
    'incline bench',
    'incline barbell bench',
  ]),
  ex('decline_bench_press', 'Decline bench press', ['chest', 'triceps'], 'horizontal_push', 'barbell', 2, [
    'decline bench press',
    'decline bench',
  ]),
  ex('dumbbell_bench_press', 'Dumbbell bench press', ['chest', 'triceps'], 'horizontal_push', 'dumbbell', 2, [
    'dumbbell bench press',
    'db bench',
    'db bench press',
  ]),
  ex('incline_dumbbell_press', 'Incline dumbbell press', ['chest', 'shoulders', 'triceps'], 'horizontal_push', 'dumbbell', 2, [
    'incline dumbbell press',
    'incline db press',
  ]),
  ex('chest_press_machine', 'Chest press machine', ['chest', 'triceps'], 'horizontal_push', 'machine', 1.5, [
    'chest press',
    'machine chest press',
  ]),
  ex('smith_machine_bench_press', 'Smith machine bench press', ['chest', 'triceps'], 'horizontal_push', 'machine', 2, [
    'smith bench',
    'smith machine bench press',
  ]),
  ex('dumbbell_fly', 'Dumbbell fly', ['chest'], 'isolation', 'dumbbell', 1, [
    'dumbbell fly',
    'db fly',
    'chest fly',
  ]),
  ex('cable_fly', 'Cable fly', ['chest'], 'isolation', 'cable', 1, [
    'cable fly',
    'cable crossover',
    'cable chest fly',
  ]),
  ex('pec_deck', 'Pec deck', ['chest'], 'isolation', 'machine', 1, ['pec deck', 'pec fly machine']),
  ex('push_up', 'Push-up', ['chest', 'triceps'], 'horizontal_push', 'bodyweight', 1.5, [
    'push up',
    'push-up',
    'pushup',
    'push ups',
  ]),
  ex('dip', 'Dip', ['chest', 'triceps', 'shoulders'], 'vertical_push', 'bodyweight', 2, [
    'dip',
    'dips',
    'chest dip',
    'parallel bar dip',
  ]),
];
