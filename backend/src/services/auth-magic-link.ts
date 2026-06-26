import { query, queryOne } from '../db/client';
import {
  generateAuthToken,
  hashAuthToken,
  isValidLoginEmail,
  magicLinkTtlMinutes,
  normalizeLoginEmail,
} from './auth-crypto';
import { findUserByLoginEmail } from './auth-session';
import { sendMagicLinkEmail } from './auth-email';

export type MagicLinkPurpose = 'upgrade' | 'login';

export interface MagicLinkRequestResult {
  sent: boolean;
  purpose: MagicLinkPurpose | null;
  /** Dev only — logged magic link URL when email is not configured. */
  devLink?: string;
}

function apiBaseUrl(): string {
  const port = process.env.PORT || '3001';
  if (process.env.NODE_ENV === 'production' && process.env.APP_URL) {
    return `${process.env.APP_URL.replace(/\/$/, '')}/api`;
  }
  return `http://localhost:${port}/api`;
}

function appBaseUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '');
}

export async function resolveMagicLinkTargetUserId(input: {
  email: string;
  sessionUserId: string | null;
}): Promise<{ targetUserId: string | null; purpose: MagicLinkPurpose | null; allowSend: boolean }> {
  const email = normalizeLoginEmail(input.email);
  if (!isValidLoginEmail(email)) {
    return { targetUserId: null, purpose: null, allowSend: false };
  }

  const existing = await findUserByLoginEmail(email);

  if (input.sessionUserId) {
    if (existing && existing.id !== input.sessionUserId) {
      return {
        targetUserId: existing.id,
        purpose: 'login',
        allowSend: true,
      };
    }
    return {
      targetUserId: input.sessionUserId,
      purpose: 'upgrade',
      allowSend: true,
    };
  }

  if (existing) {
    return { targetUserId: existing.id, purpose: 'login', allowSend: true };
  }

  return { targetUserId: null, purpose: null, allowSend: false };
}

export async function requestMagicLink(input: {
  email: string;
  sessionUserId: string | null;
}): Promise<MagicLinkRequestResult> {
  const email = normalizeLoginEmail(input.email);
  const resolved = await resolveMagicLinkTargetUserId(input);

  if (!resolved.allowSend || !resolved.targetUserId || !resolved.purpose) {
    return { sent: false, purpose: null };
  }

  const rawToken = generateAuthToken();
  const tokenHash = hashAuthToken(rawToken);
  const expiresAt = new Date(Date.now() + magicLinkTtlMinutes() * 60_000);

  await query(
    `INSERT INTO magic_link_tokens (token_hash, email, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [tokenHash, email, resolved.targetUserId, resolved.purpose, expiresAt.toISOString()]
  );

  const redirect = `${appBaseUrl()}/auth/callback`;
  const verifyUrl = `${apiBaseUrl()}/auth/verify?token=${encodeURIComponent(rawToken)}&redirect=${encodeURIComponent(redirect)}`;

  const emailResult = await sendMagicLinkEmail({ to: email, verifyUrl });

  return {
    sent: true,
    purpose: resolved.purpose,
    devLink: emailResult.devLink ?? verifyUrl,
  };
}

export interface MagicLinkVerifyResult {
  userId: string;
  purpose: MagicLinkPurpose;
  upgraded: boolean;
  switchedAccount: boolean;
}

export async function verifyMagicLink(
  rawToken: string,
  sessionUserId: string | null
): Promise<MagicLinkVerifyResult | null> {
  if (!rawToken?.trim()) return null;
  const tokenHash = hashAuthToken(rawToken);

  const row = await queryOne<{
    id: string;
    email: string;
    user_id: string;
    purpose: MagicLinkPurpose;
    expires_at: string;
    used_at: string | null;
  }>(
    `SELECT id, email, user_id, purpose, expires_at, used_at
     FROM magic_link_tokens WHERE token_hash = $1`,
    [tokenHash]
  );

  if (!row || row.used_at) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;

  await query(`UPDATE magic_link_tokens SET used_at = NOW() WHERE id = $1`, [row.id]);

  let upgraded = false;
  let switchedAccount = false;

  if (row.purpose === 'upgrade') {
    const owner = await queryOne<{ login_email: string | null }>(
      `SELECT login_email FROM users WHERE id = $1`,
      [row.user_id]
    );
    const taken = await findUserByLoginEmail(row.email);

    if (!owner?.login_email && !taken) {
      await query(
        `UPDATE users SET login_email = $1, email_verified_at = NOW() WHERE id = $2`,
        [row.email, row.user_id]
      );
      upgraded = true;
    }
  } else if (row.purpose === 'login') {
    await query(
      `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $1`,
      [row.user_id]
    );
    if (sessionUserId && sessionUserId !== row.user_id) {
      switchedAccount = true;
    }
  }

  return {
    userId: row.user_id,
    purpose: row.purpose,
    upgraded,
    switchedAccount,
  };
}
