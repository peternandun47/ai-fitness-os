import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './session-auth';

const PUBLIC_PATHS = new Set([
  '/health',
  '/ready',
  '/meta/link-preview',
  '/wearables/whoop/callback',
  '/wearables/strava/callback',
]);

export function requireSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (req.sessionUserId || PUBLIC_PATHS.has(req.path)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Authentication required.' });
}
