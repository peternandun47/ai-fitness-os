import { ARM_EXERCISES } from './arms';
import { BANDS_TRX_EXERCISES } from './bands-trx';
import { CABLES_EXTENDED_EXERCISES } from './cables-extended';
import { CORE_CARRY_EXERCISES } from './core-carry';
import { HINGE_EXERCISES } from './hinge';
import { KETTLEBELL_EXERCISES } from './kettlebell';
import { LEGS_ISOLATION_EXERCISES } from './legs-isolation';
import { MACHINES_LEGS_EXERCISES } from './machines-legs';
import { MACHINES_UPPER_EXERCISES } from './machines-upper';
import { OLYMPIC_LIFTS_EXERCISES } from './olympic-lifts';
import { PULL_BACK_EXERCISES } from './pull-back';
import { PUSH_CHEST_EXERCISES } from './push-chest';
import { PUSH_SHOULDER_EXERCISES } from './push-shoulders';
import { SQUAT_LUNGE_EXERCISES } from './squat-lunge';
import { STRONGMAN_ATHLETIC_EXERCISES } from './strongman-athletic';
import { UNILATERAL_EXERCISES } from './unilateral';
import type { ExerciseSeedRow } from './types';

/**
 * Exercise library rollout:
 * - Phase 1: ~98 gym staples — compounds, basic machines, cables, core
 * - Phase 2: machines, cables, Smith & plate-loaded variants (~46)
 * - Phase 3: kettlebell, bands, TRX, unilateral (~40)
 * - Phase 4: olympic lifts, strongman, athletic/power (~27)
 * - Phase 5: user custom exercises + catalog search API (code, not seed)
 */

const PHASE_1_MODULES: ExerciseSeedRow[][] = [
  SQUAT_LUNGE_EXERCISES,
  HINGE_EXERCISES,
  PUSH_CHEST_EXERCISES,
  PUSH_SHOULDER_EXERCISES,
  PULL_BACK_EXERCISES,
  LEGS_ISOLATION_EXERCISES,
  ARM_EXERCISES,
  CORE_CARRY_EXERCISES,
];

const PHASE_2_MODULES: ExerciseSeedRow[][] = [
  MACHINES_LEGS_EXERCISES,
  MACHINES_UPPER_EXERCISES,
  CABLES_EXTENDED_EXERCISES,
];

const PHASE_3_MODULES: ExerciseSeedRow[][] = [
  KETTLEBELL_EXERCISES,
  BANDS_TRX_EXERCISES,
  UNILATERAL_EXERCISES,
];

const PHASE_4_MODULES: ExerciseSeedRow[][] = [
  OLYMPIC_LIFTS_EXERCISES,
  STRONGMAN_ATHLETIC_EXERCISES,
];

export function buildExerciseLibrarySeed(): ExerciseSeedRow[] {
  const rows = [
    ...PHASE_1_MODULES,
    ...PHASE_2_MODULES,
    ...PHASE_3_MODULES,
    ...PHASE_4_MODULES,
  ].flat();
  validateExerciseLibrarySeed(rows);
  return rows;
}

export const EXERCISE_LIBRARY_SEED: ExerciseSeedRow[] = buildExerciseLibrarySeed();

export function validateExerciseLibrarySeed(rows: ExerciseSeedRow[]): void {
  const ids = new Set<string>();
  const aliases = new Map<string, string>();

  for (const row of rows) {
    if (ids.has(row.id)) {
      throw new Error(`Duplicate exercise id: ${row.id}`);
    }
    ids.add(row.id);

    for (const alias of row.aliases) {
      const key = alias.trim().toLowerCase();
      if (!key) continue;
      const owner = aliases.get(key);
      if (owner && owner !== row.id) {
        throw new Error(`Duplicate alias "${key}" on ${row.id} and ${owner}`);
      }
      aliases.set(key, row.id);
    }
  }
}

export type { ExerciseSeedRow } from './types';
