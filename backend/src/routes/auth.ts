import { Router, type Response } from 'express';
import { queryOne } from '../db/client';
import type { AuthenticatedRequest } from '../middleware/session-auth';
import { getSessionTokenFromRequest } from '../middleware/session-auth';
import {
  buildSessionCookie,
  clearSessionCookie,
  isValidLoginEmail,
  sessionTtlDays,
} from '../services/auth-crypto';
import {
  createAuthSession,
  createGuestUser,
  getAuthMe,
  revokeAuthSession,
} from '../services/auth-session';
import { requestMagicLink, verifyMagicLink } from '../services/auth-magic-link';
import {
  completeGoogleOAuth,
  getGoogleConfig,
  googleAppBaseUrl,
  startGoogleOAuth,
} from '../services/auth-google';

const router = Router();

function attachSession(res: Response, sessionToken: string): void {
  const maxAgeSec = sessionTtlDays() * 86_400;
  res.setHeader('Set-Cookie', buildSessionCookie(sessionToken, maxAgeSec));
}

async function startGuestSession(req: AuthenticatedRequest, res: Response) {
  const { userId } = await createGuestUser();
  const { sessionToken } = await createAuthSession(userId, req.headers['user-agent'] ?? null);
  attachSession(res, sessionToken);
  return { userId, sessionToken, isNew: true };
}

router.post('/guest', async (req: AuthenticatedRequest, res) => {
  try {
    const body = await startGuestSession(req, res);
    res.json(body);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

/** Issue a session cookie for an existing user (localStorage migration). */
router.post('/resume', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.sessionUserId) {
      return res.json({ userId: req.sessionUserId });
    }

    const headerId = req.headers['x-user-id'] as string | undefined;
    if (!headerId?.trim()) {
      return res.status(400).json({ error: 'No user to resume' });
    }

    const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [headerId]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { sessionToken } = await createAuthSession(
      headerId,
      req.headers['user-agent'] ?? null
    );
    attachSession(res, sessionToken);
    res.json({ userId: headerId });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

/** @deprecated Use POST /auth/guest — creates guest user + session. */
router.post('/session', async (req: AuthenticatedRequest, res) => {
  try {
    const body = await startGuestSession(req, res);
    res.json({ userId: body.userId, email: `user-${body.userId.slice(0, 8)}@aifitness.os`, isNew: body.isNew });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/demo', async (_req, res) => {
  const user = await queryOne<{ id: string; email: string; name: string }>(
    "SELECT id, email, name FROM users WHERE email = 'demo@aifitness.os'"
  );
  if (!user) return res.status(404).json({ error: 'Run db:seed first' });
  res.json({ userId: user.id, email: user.email, name: user.name });
});

router.get('/providers', (_req, res) => {
  res.json({
    google: getGoogleConfig().configured,
    magicLink: true,
  });
});

router.get('/google', async (req: AuthenticatedRequest, res) => {
  try {
    if (!getGoogleConfig().configured) {
      return res.status(503).json({ error: 'Google sign-in is not configured' });
    }

    let userId = req.sessionUserId;
    if (!userId) {
      const guest = await startGuestSession(req, res);
      userId = guest.userId;
    }

    const redirect = typeof req.query.redirect === 'string' ? req.query.redirect : '/auth/callback';
    const safeRedirect = redirect.startsWith('/') ? redirect : '/auth/callback';
    const url = await startGoogleOAuth(userId, safeRedirect);
    res.redirect(url);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/google/callback', async (req: AuthenticatedRequest, res) => {
  const failUrl = (error: string) => {
    const url = new URL('/auth/callback', googleAppBaseUrl());
    url.searchParams.set('error', error);
    return url.toString();
  };

  try {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    if (oauthError) {
      const code = oauthError === 'access_denied' ? 'cancelled' : 'google_failed';
      return res.redirect(failUrl(code));
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!code || !state) {
      return res.redirect(failUrl('invalid_link'));
    }

    const result = await completeGoogleOAuth(code, state);
    const { sessionToken } = await createAuthSession(
      result.userId,
      req.headers['user-agent'] ?? null
    );
    attachSession(res, sessionToken);

    const redirect = new URL(
      result.redirectPath.startsWith('/') ? result.redirectPath : '/auth/callback',
      googleAppBaseUrl()
    );
    redirect.searchParams.set('ok', '1');
    if (result.upgraded) redirect.searchParams.set('upgraded', '1');
    if (result.switchedAccount) redirect.searchParams.set('switched', '1');
    res.redirect(redirect.toString());
  } catch (e) {
    console.error('[auth] Google callback failed:', e);
    res.redirect(failUrl('google_failed'));
  }
});

router.post('/magic-link', async (req: AuthenticatedRequest, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    if (!isValidLoginEmail(email)) {
      return res.status(400).json({ error: 'Valid email required' });
    }

    const result = await requestMagicLink({
      email,
      sessionUserId: req.sessionUserId ?? null,
    });

    const payload: Record<string, unknown> = {
      ok: true,
      message: 'If that email can receive mail, you will get a sign-in link shortly.',
    };

    if (process.env.NODE_ENV !== 'production' && result.devLink) {
      payload.devLink = result.devLink;
      payload.purpose = result.purpose;
    }

    res.json(payload);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/verify', async (req: AuthenticatedRequest, res) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const redirect = typeof req.query.redirect === 'string' ? req.query.redirect : '';
    const jsonMode = req.query.json === '1' || req.headers.accept?.includes('application/json');

    const verified = await verifyMagicLink(token, req.sessionUserId ?? null);
    if (!verified) {
      if (jsonMode) return res.status(400).json({ error: 'Invalid or expired link' });
      const failUrl = redirect ? `${redirect}?error=invalid_link` : '/auth/callback?error=invalid_link';
      return res.redirect(failUrl);
    }

    const { sessionToken } = await createAuthSession(
      verified.userId,
      req.headers['user-agent'] ?? null
    );
    attachSession(res, sessionToken);

    if (jsonMode) {
      return res.json({
        userId: verified.userId,
        sessionToken,
        purpose: verified.purpose,
        upgraded: verified.upgraded,
        switchedAccount: verified.switchedAccount,
      });
    }

    const base = redirect || `${(process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '')}/auth/callback`;
    const url = new URL(base);
    url.searchParams.set('ok', '1');
    if (verified.upgraded) url.searchParams.set('upgraded', '1');
    if (verified.switchedAccount) url.searchParams.set('switched', '1');
    res.redirect(url.toString());
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/logout', async (req: AuthenticatedRequest, res) => {
  try {
    const token = getSessionTokenFromRequest(req);
    if (token) await revokeAuthSession(token);
    res.setHeader('Set-Cookie', clearSessionCookie());
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/me', async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.sessionUserId) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    const me = await getAuthMe(req.sessionUserId);
    if (!me) return res.status(401).json({ error: 'Invalid session' });
    res.json(me);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

export default router;
