import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';

const APP_BASE_PLACEHOLDER = '__APP_BASE_URL__';

let cachedTemplate: string | null = null;

function loadIndexTemplate(webDist: string): string {
  if (cachedTemplate == null) {
    cachedTemplate = fs.readFileSync(path.join(webDist, 'index.html'), 'utf-8');
  }
  return cachedTemplate;
}

/** Normalize configured public origin (APP_URL, Railway domain, or request host). */
export function resolveAppBaseUrl(req: Request, configuredAppUrl?: string): string {
  const configured = configuredAppUrl?.replace(/\/$/, '');
  if (configured) return configured;

  const railway = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railway) {
    const host = railway.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `https://${host}`;
  }

  const host = req.get('host');
  if (!host) return 'http://localhost:5173';
  const proto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol;
  return `${proto}://${host}`;
}

export const OG_IMAGE_PATH = '/branding/og-image.jpg';

export function renderSpaIndex(req: Request, webDist: string, configuredAppUrl?: string): string {
  const base = resolveAppBaseUrl(req, configuredAppUrl);
  return loadIndexTemplate(webDist).replaceAll(APP_BASE_PLACEHOLDER, base);
}

export function sendSpaIndex(req: Request, res: Response, webDist: string, configuredAppUrl?: string): void {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.type('html').send(renderSpaIndex(req, webDist, configuredAppUrl));
}

export function clearSpaIndexCache(): void {
  cachedTemplate = null;
}
