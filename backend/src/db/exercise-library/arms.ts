import { ex } from './types';

/** Phase 1 — biceps & triceps */
export const ARM_EXERCISES = [
  ex('barbell_curl', 'Barbell curl', ['biceps'], 'isolation', 'barbell', 1, ['barbell curl', 'bb curl']),
  ex('ez_bar_curl', 'EZ-bar curl', ['biceps'], 'isolation', 'barbell', 1, ['ez bar curl', 'ez-bar curl']),
  ex('dumbbell_curl', 'Dumbbell curl', ['biceps'], 'isolation', 'dumbbell', 1, [
    'dumbbell curl',
    'db curl',
  ]),
  ex('hammer_curl', 'Hammer curl', ['biceps'], 'isolation', 'dumbbell', 1, ['hammer curl', 'hammer curls']),
  ex('incline_dumbbell_curl', 'Incline dumbbell curl', ['biceps'], 'isolation', 'dumbbell', 1, [
    'incline dumbbell curl',
    'incline curl',
  ]),
  ex('preacher_curl', 'Preacher curl', ['biceps'], 'isolation', 'barbell', 1, [
    'preacher curl',
    'scott curl',
  ]),
  ex('cable_curl', 'Cable curl', ['biceps'], 'isolation', 'cable', 1, ['cable curl', 'cable bicep curl']),
  ex('concentration_curl', 'Concentration curl', ['biceps'], 'isolation', 'dumbbell', 1, [
    'concentration curl',
  ]),
  ex('tricep_pushdown', 'Tricep pushdown', ['triceps'], 'isolation', 'cable', 1, [
    'tricep pushdown',
    'triceps pushdown',
    'rope pushdown',
    'cable pushdown',
  ]),
  ex('overhead_tricep_extension', 'Overhead tricep extension', ['triceps'], 'isolation', 'dumbbell', 1, [
    'overhead tricep extension',
    'skull crusher overhead',
    'db overhead extension',
  ]),
  ex('skull_crusher', 'Skull crusher', ['triceps'], 'isolation', 'barbell', 1.5, [
    'skull crusher',
    'skull crushers',
    'lying tricep extension',
    'ez bar skull crusher',
  ]),
  ex('dumbbell_kickback', 'Tricep kickback', ['triceps'], 'isolation', 'dumbbell', 1, [
    'tricep kickback',
    'kickback',
    'dumbbell kickback',
  ]),
  ex('bench_dip', 'Bench dip', ['triceps', 'chest'], 'isolation', 'bodyweight', 1.5, [
    'bench dip',
    'tricep dip',
  ]),
];
