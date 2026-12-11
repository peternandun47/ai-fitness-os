import { expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  query: vi.fn().mockResolvedValue({ rows: [] }),
  release: vi.fn(),
}));

vi.mock('pg', () => ({
  Pool: class {
    async connect() { return client; }
  },
}));

import { query, withTransaction } from '../db/client';

it('rolls back an incomplete nested save before committing the enclosing request', async () => {
  await withTransaction(async () => {
    await query('claim request');
    await expect(withTransaction(async () => {
      await query('insert workout');
      client.query.mockRejectedValueOnce(new Error('set insert failed'));
      await query('insert set');
    })).rejects.toThrow('set insert failed');
    await query('save response');
  });

  expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
    'BEGIN',
    'claim request',
    'SAVEPOINT fitness_write_1',
    'insert workout',
    'insert set',
    'ROLLBACK TO SAVEPOINT fitness_write_1',
    'RELEASE SAVEPOINT fitness_write_1',
    'save response',
    'COMMIT',
  ]);
  expect(client.release).toHaveBeenCalledOnce();
});
