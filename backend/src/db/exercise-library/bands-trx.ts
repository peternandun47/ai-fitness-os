import { ex } from './types';

/** Phase 3 — resistance bands & suspension training */
export const BANDS_TRX_EXERCISES = [
  ex('band_pull_apart', 'Band pull-apart', ['shoulders', 'back'], 'horizontal_pull', 'band', 1, [
    'band pull apart',
    'band pull-apart',
    'resistance band pull apart',
  ]),
  ex('banded_squat', 'Banded squat', ['quads', 'glutes'], 'squat', 'band', 1.5, [
    'banded squat',
    'band squat',
    'resistance band squat',
  ]),
  ex('banded_glute_bridge', 'Banded glute bridge', ['glutes'], 'hinge', 'band', 1, [
    'banded glute bridge',
    'band glute bridge',
  ]),
  ex('banded_hip_thrust', 'Banded hip thrust', ['glutes'], 'hinge', 'band', 1.5, [
    'banded hip thrust',
    'band hip thrust',
  ]),
  ex('banded_lateral_walk', 'Banded lateral walk', ['glutes', 'hip_flexors'], 'isolation', 'band', 1, [
    'banded lateral walk',
    'monster walk',
    'lateral band walk',
  ]),
  ex('banded_face_pull', 'Banded face pull', ['shoulders', 'back'], 'pull', 'band', 1, [
    'banded face pull',
    'band face pull',
  ]),
  ex('banded_row', 'Banded row', ['back', 'biceps'], 'horizontal_pull', 'band', 1, [
    'banded row',
    'band row',
    'resistance band row',
  ]),
  ex('banded_tricep_pushdown', 'Banded tricep pushdown', ['triceps'], 'isolation', 'band', 1, [
    'banded tricep pushdown',
    'band pushdown',
    'band tricep extension',
  ]),
  ex('banded_curl', 'Banded curl', ['biceps'], 'isolation', 'band', 1, [
    'banded curl',
    'band curl',
    'resistance band curl',
  ]),
  ex('trx_row', 'TRX row', ['back', 'biceps'], 'horizontal_pull', 'trx', 1.5, [
    'trx row',
    'suspension row',
    'inverted row trx',
  ]),
  ex('trx_push_up', 'TRX push-up', ['chest', 'triceps', 'core'], 'horizontal_push', 'trx', 1.5, [
    'trx push up',
    'trx push-up',
    'suspension push up',
  ]),
  ex('trx_pistol_squat', 'TRX-assisted pistol squat', ['quads', 'glutes'], 'squat', 'trx', 2, [
    'trx pistol squat',
    'trx assisted pistol',
    'suspension pistol squat',
  ]),
  ex('trx_hamstring_curl', 'TRX hamstring curl', ['hamstrings', 'glutes'], 'hinge', 'trx', 1.5, [
    'trx hamstring curl',
    'trx leg curl',
    'suspension hamstring curl',
  ]),
  ex('trx_y_raise', 'TRX Y-raise', ['shoulders', 'back'], 'isolation', 'trx', 1, [
    'trx y raise',
    'trx y-raise',
    'suspension y raise',
  ]),
];
