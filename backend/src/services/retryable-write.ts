import { createHash } from 'node:crypto';
import { query, queryOne, withTransaction } from '../db/client';

export class WriteRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function retryableWrite<T>(
  userId: string,
  key: string | undefined,
  operation: string,
  input: unknown,
  run: () => Promise<T>
): Promise<T> {
  if (key === undefined) return withTransaction(run);
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key)) {
    throw new WriteRequestError('Invalid Idempotency-Key', 400);
  }

  const fingerprint = createHash('sha256').update(JSON.stringify([operation, input])).digest('hex');
  return withTransaction(async () => {
    const claimed = await query(
      `INSERT INTO coach_write_requests (user_id, request_key, fingerprint)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING request_key`,
      [userId, key, fingerprint]
    );
    if (!claimed.length) {
      const saved = await queryOne<{ fingerprint: string; response_json: T }>(
        'SELECT fingerprint, response_json FROM coach_write_requests WHERE user_id = $1 AND request_key = $2',
        [userId, key]
      );
      if (saved?.fingerprint !== fingerprint) {
        throw new WriteRequestError('This request key was already used for a different submission', 409);
      }
      return saved.response_json;
    }

    const response = await run();
    await query(
      'UPDATE coach_write_requests SET response_json = $3 WHERE user_id = $1 AND request_key = $2',
      [userId, key, JSON.stringify(response)]
    );
    return response;
  });
}
