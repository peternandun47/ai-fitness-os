import { createHash, randomBytes } from 'crypto';

const SESSION_COOKIE = 'apex_session';

export function authTokenSecret(): string {
  const secret = process.env.AUTH_TOKEN_SECRET?.trim() || process.env.WHOOP_TOKEN_ENCRYPTION_KEY?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_TOKEN_SECRET is required in production');
  }
  return 'dev-auth-token-secret-change-me';
}

export function hashAuthToken(rawToken: string): string {
  return createHash('sha256').update(`${authTokenSecret()}:${rawToken}`).digest('hex');
}

export function generateAuthToken(): string {
  return randomBytes(32).toString('base64url');
}

export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidLoginEmail(email: string): boolean {
  const normalized = normalizeLoginEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function sessionCookieName(): string {
  return SESSION_COOKIE;
}

export function sessionTtlDays(): number {
  const n = Number(process.env.AUTH_SESSION_TTL_DAYS ?? 30);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 90) : 30;
}

export function magicLinkTtlMinutes(): number {
  const n = Number(process.env.MAGIC_LINK_TTL_MINUTES ?? 15);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 60) : 15;
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header?.trim()) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

export function buildSessionCookie(rawToken: string, maxAgeSec: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
