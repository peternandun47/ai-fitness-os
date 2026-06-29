import { describe, it, expect } from 'vitest';
import { resolveAppBaseUrl } from '../serve-spa';

describe('serve-spa', () => {
  it('resolveAppBaseUrl prefers configured APP_URL', () => {
    const req = { get: () => undefined, protocol: 'http' } as never;
    expect(resolveAppBaseUrl(req, 'https://apex.example.com')).toBe('https://apex.example.com');
  });

  it('resolveAppBaseUrl falls back to forwarded proto and host', () => {
    const req = {
      protocol: 'http',
      get(name: string) {
        if (name === 'host') return 'apex.example.com';
        if (name === 'x-forwarded-proto') return 'https';
        return undefined;
      },
    } as never;
    expect(resolveAppBaseUrl(req)).toBe('https://apex.example.com');
  });
});
