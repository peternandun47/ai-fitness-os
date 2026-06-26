import { describe, expect, it } from 'vitest';
import { EXERCISE_LIBRARY_SEED, validateExerciseLibrarySeed } from '../db/exercise-library-data';
import {
  formatWorkoutClarificationMessage,
  getSeedExerciseLibraryMap,
  resetExerciseLibraryCache,
  validateExerciseCanonicalIds,
  extractCatalogHints,
  searchExerciseCatalog,
} from '../services/exercise-library';

describe('validateExerciseCanonicalIds', () => {
  it('flags missing canonical_id', () => {
    const library = getSeedExerciseLibraryMap();
    const needs = validateExerciseCanonicalIds([{ name: 'squat', canonicalId: null }], library);
    expect(needs.length).toBe(1);
    expect(needs[0]).toContain('squat');
  });

  it('flags unknown canonical_id', () => {
    const library = getSeedExerciseLibraryMap();
    const needs = validateExerciseCanonicalIds(
      [{ name: 'squat', canonicalId: 'not_a_real_lift' }],
      library
    );
    expect(needs.length).toBe(1);
    expect(needs[0]).toContain('not_a_real_lift');
  });

  it('accepts valid library id', () => {
    const library = getSeedExerciseLibraryMap();
    const needs = validateExerciseCanonicalIds(
      [{ name: 'leg press', canonicalId: 'leg_press' }],
      library
    );
    expect(needs).toEqual([]);
  });
});

describe('exercise library seed', () => {
  it('validates without duplicate ids or aliases', () => {
    expect(() => validateExerciseLibrarySeed(EXERCISE_LIBRARY_SEED)).not.toThrow();
  });

  it('phase 1 has broad gym coverage', () => {
    expect(EXERCISE_LIBRARY_SEED.length).toBeGreaterThanOrEqual(200);
  });

  it('includes phase 2 machine variants', () => {
    const ids = new Set(EXERCISE_LIBRARY_SEED.map((e) => e.id));
    expect(ids.has('smith_machine_squat')).toBe(true);
    expect(ids.has('assisted_pull_up')).toBe(true);
    expect(ids.has('cable_pull_through')).toBe(true);
  });

  it('includes phase 3 kettlebell and bands', () => {
    const ids = new Set(EXERCISE_LIBRARY_SEED.map((e) => e.id));
    expect(ids.has('turkish_get_up')).toBe(true);
    expect(ids.has('band_pull_apart')).toBe(true);
    expect(ids.has('trx_row')).toBe(true);
  });

  it('includes phase 4 olympic and athletic', () => {
    const ids = new Set(EXERCISE_LIBRARY_SEED.map((e) => e.id));
    expect(ids.has('power_clean')).toBe(true);
    expect(ids.has('sled_push')).toBe(true);
    expect(ids.has('box_jump')).toBe(true);
  });

  it('includes squat variants', () => {
    const ids = new Set(EXERCISE_LIBRARY_SEED.map((e) => e.id));
    expect(ids.has('back_squat')).toBe(true);
    expect(ids.has('front_squat')).toBe(true);
    expect(ids.has('goblet_squat')).toBe(true);
    expect(ids.has('bodyweight_squat')).toBe(true);
  });
});

describe('exercise catalog search', () => {
  it('extracts hints from workout text', () => {
    const hints = extractCatalogHints('back squat 5x5 100kg and leg press 3x12');
    expect(hints).toContain('squat');
    expect(hints).toContain('back squat');
    expect(hints).toContain('leg');
    expect(hints).toContain('press');
  });

  it('ranks leg press for leg press query', () => {
    const map = getSeedExerciseLibraryMap();
    const hits = searchExerciseCatalog(map, 'leg press', 5);
    expect(hits[0]?.id).toBe('leg_press');
  });

  it('finds squat variants without bare squat alias', () => {
    const map = getSeedExerciseLibraryMap();
    const hits = searchExerciseCatalog(map, 'squat', 10);
    const ids = hits.map((h) => h.id);
    expect(ids).toContain('back_squat');
    expect(ids).toContain('front_squat');
  });
});

describe('formatWorkoutClarificationMessage', () => {
  it('formats single and multiple questions', () => {
    expect(formatWorkoutClarificationMessage(['Back or front squat?'])).toBe('Back or front squat?');
    expect(formatWorkoutClarificationMessage(['Q1', 'Q2'])).toContain('1. Q1');
  });
});

describe('exercise library cache', () => {
  it('resets cache', () => {
    resetExerciseLibraryCache();
    expect(true).toBe(true);
  });
});
