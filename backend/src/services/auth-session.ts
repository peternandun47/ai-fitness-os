import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../db/client';
import {
  generateAuthToken,
  hashAuthToken,
  sessionTtlDays,
} from './auth-crypto';

export interface AuthSessionRow {
  id: string;
  user_id: string;
  expires_at: Date | string;
}

export interface AuthMe {
  userId: string;
  loginEmail: string | null;
  emailVerified: boolean;
  isGuest: boolean;
  onboardingComplete: boolean;
  name: string | null;
}

export async function createGuestUser(): Promise<{ userId: string; email: string }> {
  const id = uuidv4();
  const email = `user-${id.slice(0, 8)}@aifitness.os`;
  await query(`INSERT INTO users (id, email, name) VALUES ($1, $2, $3)`, [id, email, '']);
  await query(`INSERT INTO user_profile_constraints (user_id) VALUES ($1)`, [id]);
  return { userId: id, email };
}

export async function createAuthSession(
  userId: string,
  userAgent?: string | null
): Promise<{ sessionToken: string; expiresAt: Date }> {
  const rawToken = generateAuthToken();
  const tokenHash = hashAuthToken(rawToken);
  const ttlDays = sessionTtlDays();
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);

  await query(
    `INSERT INTO auth_sessions (user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, expiresAt.toISOString(), userAgent ?? null]
  );

  return { sessionToken: rawToken, expiresAt };
}

export async function validateAuthSession(rawToken: string): Promise<string | null> {
  if (!rawToken?.trim()) return null;
  const cutoff = process.env.AUTH_SESSION_VALID_AFTER?.trim();
  const minimumIssuedAt = cutoff ? new Date(cutoff).toISOString() : null;
  const tokenHash = hashAuthToken(rawToken);
  const row = await queryOne<AuthSessionRow>(
    `SELECT id, user_id, expires_at FROM auth_sessions
     WHERE token_hash = $1 AND expires_at > NOW()
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)`,
    [tokenHash, minimumIssuedAt]
  );
  if (!row) return null;

  await query(`UPDATE auth_sessions SET last_used_at = NOW() WHERE id = $1`, [row.id]);
  return row.user_id;
}

export async function revokeAuthSession(rawToken: string): Promise<void> {
  if (!rawToken?.trim()) return;
  const tokenHash = hashAuthToken(rawToken);
  await query(`DELETE FROM auth_sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function getAuthMe(userId: string): Promise<AuthMe | null> {
  const user = await queryOne<{
    id: string;
    login_email: string | null;
    email_verified_at: string | null;
    onboarding_completed_at: string | null;
    name: string | null;
  }>(
    `SELECT id, login_email, email_verified_at, onboarding_completed_at, name
     FROM users WHERE id = $1`,
    [userId]
  );
  if (!user) return null;

  const emailVerified = user.email_verified_at != null && Boolean(user.login_email);
  return {
    userId: user.id,
    loginEmail: user.login_email,
    emailVerified,
    isGuest: !emailVerified,
    onboardingComplete: user.onboarding_completed_at != null,
    name: user.name,
  };
}

export async function findUserByLoginEmail(email: string): Promise<{ id: string } | null> {
  return queryOne<{ id: string }>(
    `SELECT id FROM users WHERE LOWER(login_email) = LOWER($1)`,
    [email]
  );
}
