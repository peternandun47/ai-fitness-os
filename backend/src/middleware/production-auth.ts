import type { Request, Response, NextFunction } from 'express';
import { queryOne } from '../db/client';

const PUBLIC_PATHS = new Set(['/health', '/auth/session', '/auth/demo']);

const PUBLIC_PREFIXES = ['/wearables/whoop/callback', '/wearables/strava/callback'];

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/** In production, require a valid X-User-Id except on session/OAuth/health routes. */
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

  const userId = req.headers['x-user-id'] as string | undefined;
  if (!userId) {
    res.status(401).json({ error: 'X-User-Id required — call POST /api/auth/session first' });
    return;
  }

  const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [userId]);
  if (!existing) {
    res.status(401).json({ error: 'Invalid user session' });
    return;
  }

  next();
}

export { isProduction };
