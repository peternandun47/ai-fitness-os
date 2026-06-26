import { ex } from './types';

/** Phase 2 — leg & glute machines */
export const MACHINES_LEGS_EXERCISES = [
  ex('smith_machine_squat', 'Smith machine squat', ['quads', 'glutes'], 'squat', 'machine', 2.5, [
    'smith squat',
    'smith machine squat',
  ]),
  ex('smith_machine_front_squat', 'Smith machine front squat', ['quads', 'core'], 'squat', 'machine', 2.5, [
    'smith front squat',
    'smith machine front squat',
  ]),
  ex('pendulum_squat', 'Pendulum squat', ['quads', 'glutes'], 'squat', 'machine', 2.5, [
    'pendulum squat',
    'pendulum squat machine',
  ]),
  ex('v_squat_machine', 'V-squat machine', ['quads', 'glutes'], 'squat', 'machine', 2, [
    'v squat',
    'v-squat',
    'v squat machine',
  ]),
  ex('horizontal_leg_press', 'Horizontal leg press', ['quads', 'glutes'], 'squat', 'machine', 2, [
    'horizontal leg press',
    'seated leg press machine',
  ]),
  ex('single_leg_press', 'Single-leg press', ['quads', 'glutes'], 'squat', 'machine', 1.5, [
    'single leg press',
    'single-leg leg press',
    'unilateral leg press',
  ]),
  ex('sissy_squat', 'Sissy squat', ['quads'], 'squat', 'machine', 1.5, [
    'sissy squat',
    'sissy squat machine',
  ]),
  ex('glute_ham_raise', 'Glute-ham raise', ['hamstrings', 'glutes'], 'hinge', 'machine', 2, [
    'glute ham raise',
    'ghd',
    'ghd raise',
    'glute ham developer',
  ]),
  ex('reverse_hyper', 'Reverse hyperextension', ['glutes', 'hamstrings', 'back'], 'hinge', 'machine', 1.5, [
    'reverse hyper',
    'reverse hyperextension',
  ]),
  ex('hip_thrust_machine', 'Hip thrust machine', ['glutes', 'hamstrings'], 'hinge', 'machine', 1.5, [
    'hip thrust machine',
    'glute drive machine',
  ]),
  ex('standing_leg_curl', 'Standing leg curl', ['hamstrings'], 'isolation', 'machine', 1, [
    'standing leg curl',
    'standing hamstring curl',
  ]),
  ex('donkey_calf_raise', 'Donkey calf raise', ['calves'], 'isolation', 'machine', 1, [
    'donkey calf raise',
    'donkey calf raises',
  ]),
  ex('single_leg_extension', 'Single-leg extension', ['quads'], 'isolation', 'machine', 1, [
    'single leg extension',
    'unilateral leg extension',
  ]),
  ex('single_leg_curl', 'Single-leg curl', ['hamstrings'], 'isolation', 'machine', 1, [
    'single leg curl',
    'unilateral leg curl',
  ]),
];
