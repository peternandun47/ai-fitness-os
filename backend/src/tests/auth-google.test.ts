import { describe, it, expect, afterEach } from 'vitest';
import { getGoogleConfig } from '../services/auth-google';

describe('google auth config', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  it('reports configured when client id and secret are set', () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    process.env.APP_URL = 'http://localhost:5173';

    const config = getGoogleConfig();
    expect(config.configured).toBe(true);
    expect(config.clientId).toBe('test-client-id');
    expect(config.redirectUri).toBe('http://localhost:5173/api/auth/google/callback');
  });

  it('reports not configured when credentials are missing', () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    const config = getGoogleConfig();
    expect(config.configured).toBe(false);
  });

  it('uses GOOGLE_REDIRECT_URI when set', () => {
    process.env.GOOGLE_CLIENT_ID = 'id';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:3001/api/auth/google/callback';

    expect(getGoogleConfig().redirectUri).toBe('http://localhost:3001/api/auth/google/callback');
  });
});
