import { describe, expect, it } from 'vitest';
import { runOfflineEval } from '../coach-eval/run-offline';

describe('coach eval (offline)', () => {
  it('passes correction-intent scenario', () => {
    const report = runOfflineEval(['correction-intent-offline']);
    expect(report.failed).toBe(0);
    expect(report.scenarios[0]?.passed).toBe(true);
  });
});
