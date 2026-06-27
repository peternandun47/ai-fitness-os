import { query, queryOne } from '../db/client';
import { normalizeLoginEmail } from './auth-crypto';
import { findUserByLoginEmail } from './auth-session';
import { generateOAuthState } from './token-crypto';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const SCOPES = ['openid', 'email', 'profile'].join(' ');

export interface GoogleConfig {
  configured: boolean;
  clientId: string | null;
  redirectUri: string;
}

export interface GoogleSignInResult {
  userId: string;
  upgraded: boolean;
  switchedAccount: boolean;
  redirectPath: string;
}

interface GoogleTokenResponse {
  access_token: string;
}

interface GoogleUserInfo {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

function appBaseUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '');
}

export function getGoogleConfig(): GoogleConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || null;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || null;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() || `${appBaseUrl()}/api/auth/google/callback`;

  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    redirectUri,
  };
}

export async function findUserByGoogleSub(googleSub: string): Promise<{ id: string } | null> {
  return queryOne<{ id: string }>(`SELECT id FROM users WHERE google_sub = $1`, [googleSub]);
}

export async function resolveGoogleSignIn(input: {
  googleSub: string;
  email: string;
  name: string | null;
  sessionUserId: string;
}): Promise<{ userId: string; upgraded: boolean; switchedAccount: boolean }> {
  const email = normalizeLoginEmail(input.email);
  let upgraded = false;
  let switchedAccount = false;

  const bySub = await findUserByGoogleSub(input.googleSub);
  if (bySub) {
    if (bySub.id !== input.sessionUserId) switchedAccount = true;
    await query(
      `UPDATE users
       SET login_email = COALESCE(login_email, $1),
           email_verified_at = COALESCE(email_verified_at, NOW())
       WHERE id = $2`,
      [email, bySub.id]
    );
    return { userId: bySub.id, upgraded: false, switchedAccount };
  }

  const byEmail = await findUserByLoginEmail(email);
  if (byEmail) {
    const row = await queryOne<{ google_sub: string | null }>(
      `SELECT google_sub FROM users WHERE id = $1`,
      [byEmail.id]
    );
    if (row?.google_sub && row.google_sub !== input.googleSub) {
      throw new Error('This email is linked to a different Google account');
    }

    await query(
      `UPDATE users
       SET google_sub = $1,
           email_verified_at = COALESCE(email_verified_at, NOW())
       WHERE id = $2 AND google_sub IS NULL`,
      [input.googleSub, byEmail.id]
    );
    if (byEmail.id !== input.sessionUserId) switchedAccount = true;
    return { userId: byEmail.id, upgraded: false, switchedAccount };
  }

  const sessionUser = await queryOne<{
    login_email: string | null;
    google_sub: string | null;
    name: string | null;
  }>(`SELECT login_email, google_sub, name FROM users WHERE id = $1`, [input.sessionUserId]);
  if (!sessionUser) throw new Error('Session user not found');

  if (!sessionUser.login_email && !sessionUser.google_sub) {
    const name = input.name?.trim() || sessionUser.name || '';
    await query(
      `UPDATE users
       SET login_email = $1,
           google_sub = $2,
           email_verified_at = NOW(),
           name = CASE WHEN COALESCE(name, '') = '' THEN $3 ELSE name END
       WHERE id = $4`,
      [email, input.googleSub, name, input.sessionUserId]
    );
    upgraded = true;
    return { userId: input.sessionUserId, upgraded, switchedAccount: false };
  }

  if (sessionUser.login_email && normalizeLoginEmail(sessionUser.login_email) === email) {
    await query(
      `UPDATE users
       SET google_sub = $1,
           email_verified_at = COALESCE(email_verified_at, NOW())
       WHERE id = $2`,
      [input.googleSub, input.sessionUserId]
    );
    return { userId: input.sessionUserId, upgraded: false, switchedAccount: false };
  }

  await query(
    `UPDATE users
     SET login_email = $1,
         google_sub = $2,
         email_verified_at = NOW()
     WHERE id = $3`,
    [email, input.googleSub, input.sessionUserId]
  );
  upgraded = true;
  return { userId: input.sessionUserId, upgraded, switchedAccount: false };
}

export async function startGoogleOAuth(userId: string, redirectPath = '/auth/callback'): Promise<string> {
  const config = getGoogleConfig();
  if (!config.configured || !config.clientId) {
    throw new Error('Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  }

  const state = generateOAuthState();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    `INSERT INTO oauth_states (state, user_id, provider, redirect_path, expires_at)
     VALUES ($1, $2, 'google', $3, $4)`,
    [state, userId, redirectPath, expiresAt.toISOString()]
  );

  const url = new URL(AUTH_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('state', state);
  url.searchParams.set('access_type', 'online');
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

async function exchangeGoogleCode(code: string, redirectUri: string): Promise<string> {
  const config = getGoogleConfig();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google token exchange failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as GoogleTokenResponse;
  return data.access_token;
}

async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('Failed to fetch Google profile');
  return res.json() as Promise<GoogleUserInfo>;
}

export async function completeGoogleOAuth(code: string, state: string): Promise<GoogleSignInResult> {
  const oauthState = await queryOne<{
    user_id: string;
    redirect_path: string;
    expires_at: string;
  }>(
    `SELECT user_id, redirect_path, expires_at FROM oauth_states WHERE state = $1 AND provider = 'google'`,
    [state]
  );

  if (!oauthState) throw new Error('Invalid or expired OAuth state');
  if (new Date(oauthState.expires_at) < new Date()) {
    await query('DELETE FROM oauth_states WHERE state = $1', [state]);
    throw new Error('OAuth state expired. Try signing in again.');
  }

  const config = getGoogleConfig();
  const accessToken = await exchangeGoogleCode(code, config.redirectUri);
  const profile = await fetchGoogleUserInfo(accessToken);

  if (!profile.sub) throw new Error('Google profile missing subject id');
  if (!profile.email) throw new Error('Google account has no email');
  if (!profile.email_verified) throw new Error('Google email is not verified');

  const resolved = await resolveGoogleSignIn({
    googleSub: profile.sub,
    email: profile.email,
    name: profile.name ?? null,
    sessionUserId: oauthState.user_id,
  });

  await query('DELETE FROM oauth_states WHERE state = $1', [state]);

  return {
    userId: resolved.userId,
    upgraded: resolved.upgraded,
    switchedAccount: resolved.switchedAccount,
    redirectPath: oauthState.redirect_path,
  };
}

export { appBaseUrl as googleAppBaseUrl };
