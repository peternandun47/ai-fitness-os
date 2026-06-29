import type { Request, Response, NextFunction } from 'express';
import { queryOne } from '../db/client';
import type { AuthenticatedRequest } from './session-auth';

const PUBLIC_PATHS = new Set([
  '/health',
  '/meta/link-preview',
  '/auth/guest',
  '/auth/session',
  '/auth/demo',
  '/auth/magic-link',
  '/auth/verify',
  '/auth/providers',
  '/auth/google',
  '/auth/google/callback',
]);

const PUBLIC_PREFIXES = ['/wearables/whoop/callback', '/wearables/strava/callback'];

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

async function hasValidUserId(userId: string): Promise<boolean> {
  const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [userId]);
  return Boolean(existing);
}

/** In production, require a valid session or X-User-Id except on public routes. */
export async function productionAuthGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isProduction()) {
    next();
    return;
  }

  const path = req.path;
  if (PUBLIC_PATHS.has(path) || PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    next();
    return;
  }

  const authReq = req as AuthenticatedRequest;
  if (authReq.sessionUserId) {
    next();
    return;
  }

  const headerId = req.headers['x-user-id'] as string | undefined;
  if (headerId && (await hasValidUserId(headerId))) {
    next();
    return;
  }

  res.status(401).json({
    error: 'Authentication required — call POST /api/auth/guest or sign in with a magic link',
  });
}

export { isProduction };
