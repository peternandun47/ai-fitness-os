import { describe, expect, it } from 'vitest';
import { expandAllGeneratedScenarios, poolStats, sampleGeneratedScenarios } from '../coach-eval/scenario-generator';
import { resolveEvalScenarios } from '../coach-eval/scenarios';

describe('scenario generator', () => {
  it('expands at least 500 unique scenarios', () => {
    const pool = expandAllGeneratedScenarios();
    const ids = new Set(pool.map((s) => s.id));
    expect(pool.length).toBeGreaterThanOrEqual(500);
    expect(ids.size).toBe(pool.length);
  });

  it('pool stats match categories', () => {
    const stats = poolStats();
    expect(stats.total).toBeGreaterThanOrEqual(500);
    expect(stats.byCategory.nutrition).toBeGreaterThan(100);
    expect(stats.byCategory.training).toBeGreaterThan(100);
    expect(stats.byCategory.health).toBeGreaterThan(50);
  });

  it('samples reproducibly with seed', () => {
    const a = sampleGeneratedScenarios({ count: 500, seed: 7 }).map((s) => s.id);
    const b = sampleGeneratedScenarios({ count: 500, seed: 7 }).map((s) => s.id);
    expect(a).toEqual(b);
  });

  it('resolveEvalScenarios merges golden + generated', () => {
    const set = resolveEvalScenarios({ count: 500, sample: 10, seed: 1 });
    expect(set.length).toBeGreaterThan(10);
  });
});
