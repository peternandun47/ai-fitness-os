import { ex } from './types';

/** Phase 1 — leg isolation & calves */
export const LEGS_ISOLATION_EXERCISES = [
  ex('leg_curl', 'Leg curl', ['hamstrings'], 'isolation', 'machine', 1.5, [
    'leg curl',
    'hamstring curl',
    'lying leg curl',
  ]),
  ex('seated_leg_curl', 'Seated leg curl', ['hamstrings'], 'isolation', 'machine', 1.5, [
    'seated leg curl',
    'seated hamstring curl',
  ]),
  ex('nordic_curl', 'Nordic curl', ['hamstrings'], 'isolation', 'bodyweight', 2, [
    'nordic curl',
    'nordic ham curl',
  ]),
  ex('leg_extension', 'Leg extension', ['quads'], 'isolation', 'machine', 1.5, [
    'leg extension',
    'quad extension',
  ]),
  ex('hip_abduction', 'Hip abduction', ['glutes', 'hip_flexors'], 'isolation', 'machine', 1, [
    'hip abduction',
    'abductor machine',
    'abduction machine',
  ]),
  ex('hip_adduction', 'Hip adduction', ['adductors'], 'isolation', 'machine', 1, [
    'hip adduction',
    'adductor machine',
    'adduction machine',
  ]),
  ex('calf_raise', 'Standing calf raise', ['calves'], 'isolation', 'machine', 1, [
    'calf raise',
    'calf raises',
    'standing calf raise',
  ]),
  ex('seated_calf_raise', 'Seated calf raise', ['calves'], 'isolation', 'machine', 1, [
    'seated calf raise',
    'seated calf raises',
  ]),
  ex('leg_press_calf_raise', 'Leg press calf raise', ['calves'], 'isolation', 'machine', 1, [
    'leg press calf raise',
    'calf press',
  ]),
];
