import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getPool } from '../db/client';
import { validateAuthSession, createAuthSession } from '../services/auth-session';
import router from '../routes';

vi.mock('../db/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../db/client')>(),
  getPool: vi.fn(),
}));

vi.mock('../services/auth-session', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/auth-session')>(),
  validateAuthSession: vi.fn(async (token) => token === 'valid-session' ? 'authenticated-user' : null),
  createAuthSession: vi.fn(),
}));

const app = express().use('/api', router);
let server: ReturnType<typeof app.listen>;
let origin: string;

beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe('API session isolation', () => {
  it('requires session credentials for protected requests and session resumption', async () => {
    const headers = { 'X-User-Id': 'unverified-user' };
    const protectedRequest = fetch(origin + '/profile', { headers });
    const resumeRequest = fetch(origin + '/auth/resume', { method: 'POST', headers });

    expect((await protectedRequest).status).toBe(401);
    expect((await resumeRequest).status).toBe(401);
    expect(createAuthSession).not.toHaveBeenCalled();
  });

  it('uses the authenticated session identity for cookie and bearer requests', async () => {
    const credentialHeaders: Record<string, string>[] = [
      { Cookie: 'apex_session=valid-session', 'X-User-Id': 'other-user' },
      { Authorization: 'Bearer valid-session', 'X-User-Id': 'other-user' },
    ];
    for (const headers of credentialHeaders) {
      const response = await fetch(origin + '/auth/resume', { method: 'POST', headers });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ userId: 'authenticated-user' });
    }
    expect(validateAuthSession).toHaveBeenCalledTimes(2);
    expect(createAuthSession).not.toHaveBeenCalled();
  });

  it('disables the shared demo route on Railway', async () => {
    vi.stubEnv('RAILWAY_ENVIRONMENT', 'production');
    expect((await fetch(origin + '/auth/demo', { method: 'POST' })).status).toBe(404);
  });

  it('keeps liveness available and fails readiness when the database probe fails', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(getPool).mockReturnValue({ query } as unknown as ReturnType<typeof getPool>);
    expect((await fetch(origin + '/ready')).status).toBe(200);
    const unavailable = await fetch(origin + '/ready');
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({ status: 'unavailable' });
    expect((await fetch(origin + '/health')).status).toBe(200);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
