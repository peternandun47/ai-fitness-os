import { describe, it, expect } from 'vitest';
import {
  extractBearerToken,
  hashAuthToken,
  isValidLoginEmail,
  normalizeLoginEmail,
  parseCookieHeader,
} from '../services/auth-crypto';

describe('auth crypto', () => {
  it('normalizeLoginEmail trims and lowercases', () => {
    expect(normalizeLoginEmail('  User@Example.COM ')).toBe('user@example.com');
  });

  it('isValidLoginEmail rejects malformed addresses', () => {
    expect(isValidLoginEmail('user@example.com')).toBe(true);
    expect(isValidLoginEmail('not-an-email')).toBe(false);
    expect(isValidLoginEmail('@missing.local')).toBe(false);
  });

  it('hashAuthToken is stable for the same input', () => {
    const a = hashAuthToken('test-token');
    const b = hashAuthToken('test-token');
    expect(a).toBe(b);
    expect(a).not.toBe(hashAuthToken('other-token'));
  });

  it('parseCookieHeader decodes cookie pairs', () => {
    expect(parseCookieHeader('apex_session=abc%3D123; other=1')).toEqual({
      apex_session: 'abc=123',
      other: '1',
    });
  });

  it('extractBearerToken reads Authorization header', () => {
    expect(extractBearerToken('Bearer tok.en')).toBe('tok.en');
    expect(extractBearerToken('Basic x')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });
});
