import type { Request, Response, NextFunction } from 'express';
import {
  extractBearerToken,
  parseCookieHeader,
  sessionCookieName,
} from '../services/auth-crypto';
import { validateAuthSession } from '../services/auth-session';

export interface AuthenticatedRequest extends Request {
  sessionUserId?: string;
  sessionToken?: string;
}

export async function sessionAuthMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[sessionCookieName()];
    const bearerToken = extractBearerToken(req.headers.authorization);
    const rawToken = bearerToken ?? cookieToken ?? null;

    if (rawToken) {
      const userId = await validateAuthSession(rawToken);
      if (userId) {
        req.sessionUserId = userId;
        req.sessionToken = rawToken;
      }
    }
    next();
  } catch (e) {
    next(e);
  }
}

export function getSessionTokenFromRequest(req: AuthenticatedRequest): string | null {
  if (req.sessionToken) return req.sessionToken;
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[sessionCookieName()] ?? extractBearerToken(req.headers.authorization);
}
