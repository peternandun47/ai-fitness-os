import { ex } from './types';

/** Phase 1 — hinge & posterior chain */
export const HINGE_EXERCISES = [
  ex('conventional_deadlift', 'Conventional deadlift', ['hamstrings', 'glutes', 'back'], 'hinge', 'barbell', 3, [
    'deadlift',
    'conventional deadlift',
    'barbell deadlift',
  ]),
  ex('romanian_deadlift', 'Romanian deadlift', ['hamstrings', 'glutes'], 'hinge', 'barbell', 2.5, [
    'romanian deadlift',
    'rdl',
    'barbell rdl',
  ]),
  ex('dumbbell_rdl', 'Dumbbell RDL', ['hamstrings', 'glutes'], 'hinge', 'dumbbell', 2, [
    'dumbbell rdl',
    'db rdl',
    'dumbbell romanian deadlift',
  ]),
  ex('single_leg_rdl', 'Single-leg RDL', ['hamstrings', 'glutes'], 'hinge', 'dumbbell', 2, [
    'single leg rdl',
    'single-leg rdl',
    'sl rdl',
  ]),
  ex('sumo_deadlift', 'Sumo deadlift', ['hamstrings', 'glutes', 'quads'], 'hinge', 'barbell', 3, [
    'sumo deadlift',
  ]),
  ex('trap_bar_deadlift', 'Trap bar deadlift', ['hamstrings', 'glutes', 'quads'], 'hinge', 'barbell', 2.5, [
    'trap bar deadlift',
    'hex bar deadlift',
    'hex bar',
  ]),
  ex('hip_thrust', 'Hip thrust', ['glutes', 'hamstrings'], 'hinge', 'barbell', 2, [
    'hip thrust',
    'barbell hip thrust',
  ]),
  ex('glute_bridge', 'Glute bridge', ['glutes'], 'hinge', 'bodyweight', 1.5, ['glute bridge']),
  ex('good_morning', 'Good morning', ['hamstrings', 'back'], 'hinge', 'barbell', 2.5, ['good morning']),
  ex('back_extension', 'Back extension', ['back', 'glutes', 'hamstrings'], 'hinge', 'bodyweight', 1.5, [
    'back extension',
    'hyperextension',
    '45 degree back extension',
  ]),
  ex('kettlebell_swing', 'Kettlebell swing', ['glutes', 'hamstrings'], 'hinge', 'kettlebell', 2, [
    'kettlebell swing',
    'kb swing',
    'swings',
  ]),
];
