import { encryptSecret, decryptSecret, generateOAuthState } from './token-crypto';
import { query, queryOne } from '../db/client';
import {
  inferProfileDraft,
  normalizeWearablePayload,
  type ProfileDraft,
  type WearableImportPayload,
} from './wearable-import';
import { upsertWearableMetrics } from './healthkit';
import { compareIsoDatesDesc } from '../utils/dates';
import { invalidateTodayBriefCache } from './today-insights-llm';
import type { CardioSession } from '@ai-fitness-os/shared';
import { isRunSport, toCardioSession } from './cardio-context';

const STRAVA_API = 'https://www.strava.com/api/v3';
const AUTH_URL = 'https://www.strava.com/oauth/authorize';
const TOKEN_URL = 'https://www.strava.com/oauth/token';
/** Days of Strava activities to pull on sync (stored in DB for fast dashboard reads). */
const STRAVA_SYNC_DAYS = 90;

const stravaStatsCache = new Map<string, { stats: StravaAthleteRunStats; at: number }>();
const STRAVA_STATS_CACHE_MS = 60 * 60 * 1000;

const stravaRunsCache = new Map<string, { runs: CardioSession[]; at: number }>();
const STRAVA_RUNS_CACHE_MS = 10 * 60 * 1000;

export function invalidateStravaRunsCache(userId?: string): void {
  if (!userId) {
    stravaRunsCache.clear();
    return;
  }
  for (const key of stravaRunsCache.keys()) {
    if (key.startsWith(`${userId}:`)) stravaRunsCache.delete(key);
  }
}

const STRAVA_SCOPES = ['read', 'activity:read_all', 'profile:read_all'].join(',');

export interface StravaConfig {
  configured: boolean;
  clientId: string | null;
  redirectUri: string;
}

export interface StravaConnectionStatus {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  externalUserId: string | null;
}

interface WearableConnectionRow {
  user_id: string;
  provider: string;
  external_user_id: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  scopes: string[] | null;
  connected_at: string;
  last_sync_at: string | null;
}

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in: number;
  athlete?: { id: number };
}

interface StravaAthlete {
  id: number;
  firstname?: string;
  lastname?: string;
  weight?: number;
}

interface StravaActivity {
  id: number;
  name: string;
  type: string;
  sport_type?: string;
  start_date_local: string;
  moving_time: number;
  elapsed_time: number;
  distance?: number;
  calories?: number;
  kilojoules?: number;
  suffer_score?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  has_heartrate?: boolean;
  average_speed?: number;
  max_speed?: number;
  average_cadence?: number;
  total_elevation_gain?: number;
  elev_high?: number;
  elev_low?: number;
  average_watts?: number;
  weighted_average_watts?: number;
  device_watts?: boolean;
  trainer?: boolean;
  commute?: boolean;
}

export function getStravaConfig(): StravaConfig {
  const clientId = process.env.STRAVA_CLIENT_ID ?? null;
  const redirectUri =
    process.env.STRAVA_REDIRECT_URI ?? 'http://localhost:3001/api/wearables/strava/callback';
  return {
    configured: Boolean(clientId && process.env.STRAVA_CLIENT_SECRET),
    clientId,
    redirectUri,
  };
}

function appBaseUrl(): string {
  return process.env.APP_URL ?? 'http://localhost:5173';
}

async function stravaFetch<T>(path: string, accessToken: string, queryParams?: Record<string, string>): Promise<T> {
  const url = new URL(`${STRAVA_API}${path}`);
  if (queryParams) {
    for (const [k, v] of Object.entries(queryParams)) {
      if (v) url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Strava API ${path} failed (${res.status}): ${body}`);
  }
  return res.json() as Promise<T>;
}

async function exchangeToken(body: Record<string, string>): Promise<StravaTokenResponse> {
  const config = getStravaConfig();
  if (!config.clientId || !process.env.STRAVA_CLIENT_SECRET) {
    throw new Error('Strava is not configured on the server');
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...body,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Strava token exchange failed (${res.status}): ${err}`);
  }
  return res.json() as Promise<StravaTokenResponse>;
}

async function saveConnection(
  userId: string,
  tokens: StravaTokenResponse,
  externalUserId?: string | null
): Promise<void> {
  const expiresAt = new Date(tokens.expires_at * 1000);
  await query(
    `INSERT INTO wearable_connections
      (user_id, provider, external_user_id, access_token_enc, refresh_token_enc, token_expires_at, scopes, connected_at)
     VALUES ($1, 'strava', $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (user_id, provider) DO UPDATE SET
       external_user_id = EXCLUDED.external_user_id,
       access_token_enc = EXCLUDED.access_token_enc,
       refresh_token_enc = COALESCE(EXCLUDED.refresh_token_enc, wearable_connections.refresh_token_enc),
       token_expires_at = EXCLUDED.token_expires_at,
       scopes = EXCLUDED.scopes,
       updated_at = NOW()`,
    [
      userId,
      externalUserId ?? null,
      encryptSecret(tokens.access_token),
      tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      expiresAt.toISOString(),
      STRAVA_SCOPES.split(','),
    ]
  );
}

export async function getStravaConnectionStatus(userId: string): Promise<StravaConnectionStatus> {
  const config = getStravaConfig();
  const row = await queryOne<WearableConnectionRow>(
    `SELECT * FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );
  return {
    configured: config.configured,
    connected: Boolean(row),
    connectedAt: row?.connected_at ?? null,
    lastSyncAt: row?.last_sync_at ?? null,
    externalUserId: row?.external_user_id ?? null,
  };
}

export async function startStravaOAuth(userId: string, redirectPath = '/onboarding'): Promise<string> {
  const config = getStravaConfig();
  if (!config.configured || !config.clientId) {
    throw new Error('Strava OAuth is not configured. Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET.');
  }

  const state = generateOAuthState();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    `INSERT INTO oauth_states (state, user_id, provider, redirect_path, expires_at)
     VALUES ($1, $2, 'strava', $3, $4)`,
    [state, userId, redirectPath, expiresAt.toISOString()]
  );

  const url = new URL(AUTH_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('approval_prompt', 'auto');
  url.searchParams.set('scope', STRAVA_SCOPES);
  url.searchParams.set('state', state);
  return url.toString();
}

export async function completeStravaOAuth(code: string, state: string): Promise<string> {
  const oauthState = await queryOne<{
    user_id: string;
    redirect_path: string;
    expires_at: string;
  }>(
    `SELECT user_id, redirect_path, expires_at FROM oauth_states WHERE state = $1 AND provider = 'strava'`,
    [state]
  );

  if (!oauthState) throw new Error('Invalid or expired OAuth state');
  if (new Date(oauthState.expires_at) < new Date()) {
    await query('DELETE FROM oauth_states WHERE state = $1', [state]);
    throw new Error('OAuth state expired. Try connecting again.');
  }

  const tokens = await exchangeToken({
    grant_type: 'authorization_code',
    code,
  });

  const athleteId = tokens.athlete?.id != null ? String(tokens.athlete.id) : null;
  await saveConnection(oauthState.user_id, tokens, athleteId);
  await query('DELETE FROM oauth_states WHERE state = $1', [state]);

  try {
    await syncStravaData(oauthState.user_id);
  } catch (e) {
    console.warn('Strava initial sync failed:', e);
  }

  const redirect = new URL(oauthState.redirect_path, appBaseUrl());
  redirect.searchParams.set('strava', 'connected');
  return redirect.toString();
}

async function getValidAccessToken(userId: string): Promise<string> {
  const row = await queryOne<WearableConnectionRow>(
    `SELECT * FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );
  if (!row) throw new Error('Strava is not connected');

  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at) : null;
  const stillValid = expiresAt && expiresAt.getTime() > Date.now() + 60_000;

  if (stillValid) {
    return decryptSecret(row.access_token_enc);
  }

  if (!row.refresh_token_enc) {
    throw new Error('Strava session expired. Reconnect your account.');
  }

  const tokens = await exchangeToken({
    grant_type: 'refresh_token',
    refresh_token: decryptSecret(row.refresh_token_enc),
  });

  await saveConnection(userId, tokens, row.external_user_id);
  return tokens.access_token;
}

function dateFromLocalIso(iso: string): string {
  return iso.split('T')[0];
}

function unixDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return String(Math.floor(d.getTime() / 1000));
}

function activitySportLabel(activity: StravaActivity): string {
  return (activity.sport_type ?? activity.type ?? 'workout').toLowerCase();
}

function mapStravaActivity(activity: StravaActivity): NonNullable<WearableImportPayload['workouts']>[number] {
  const sport = activitySportLabel(activity);
  const durationMin = Math.max(1, Math.round((activity.moving_time || activity.elapsed_time) / 60));
  const elapsedMin = Math.max(1, Math.round(activity.elapsed_time / 60));
  const distanceKm =
    activity.distance != null && activity.distance > 0
      ? Math.round((activity.distance / 1000) * 10) / 10
      : undefined;

  let avgPaceMinPerKm: number | undefined;
  let avgSpeedKmh: number | undefined;
  let maxSpeedKmh: number | undefined;
  if (activity.distance && activity.distance > 0 && activity.moving_time > 0) {
    if (sport.includes('run') || sport.includes('walk') || sport.includes('hike')) {
      avgPaceMinPerKm = Math.round((activity.moving_time / 60 / (activity.distance / 1000)) * 10) / 10;
    } else if (sport.includes('ride') || sport.includes('bike')) {
      avgSpeedKmh = Math.round((activity.distance / 1000 / (activity.moving_time / 3600)) * 10) / 10;
    }
  }
  if (activity.max_speed != null && activity.max_speed > 0) {
    maxSpeedKmh = Math.round(activity.max_speed * 3.6 * 10) / 10;
  } else if (activity.average_speed != null && activity.average_speed > 0 && !avgSpeedKmh) {
    avgSpeedKmh = Math.round(activity.average_speed * 3.6 * 10) / 10;
  }

  const startTimeLocal = activity.start_date_local.includes('T')
    ? activity.start_date_local.split('T')[1]?.slice(0, 5)
    : undefined;

  return {
    type: sport,
    durationMin,
    elapsedMin,
    calories: activity.calories,
    kilojoules: activity.kilojoules,
    stravaId: activity.id,
    name: activity.name,
    startTimeLocal,
    distanceKm,
    avgHr: activity.average_heartrate,
    maxHr: activity.max_heartrate,
    hasHeartrate: activity.has_heartrate,
    avgPaceMinPerKm,
    avgSpeedKmh,
    maxSpeedKmh,
    avgCadence: activity.average_cadence,
    elevationM:
      activity.total_elevation_gain != null ? Math.round(activity.total_elevation_gain) : undefined,
    elevHighM: activity.elev_high != null ? Math.round(activity.elev_high) : undefined,
    elevLowM: activity.elev_low != null ? Math.round(activity.elev_low) : undefined,
    relativeEffort: activity.suffer_score,
    avgWatts: activity.average_watts ?? activity.weighted_average_watts,
    indoor: activity.trainer ?? false,
    commute: activity.commute ?? false,
  };
}

export async function fetchStravaActivitiesPaged(
  accessToken: string,
  daysBack: number
): Promise<StravaActivity[]> {
  const after = unixDaysAgo(daysBack);
  const all: StravaActivity[] = [];
  const maxPages = 10;

  for (let page = 1; page <= maxPages; page++) {
    const batch = await stravaFetch<StravaActivity[]>('/athlete/activities', accessToken, {
      after,
      per_page: '100',
      page: String(page),
    });
    if (!batch?.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }

  return all;
}

export async function syncStravaData(userId: string): Promise<{ profileDraft: ProfileDraft; syncDays: number }> {
  const accessToken = await getValidAccessToken(userId);

  const [athlete, activities] = await Promise.all([
    stravaFetch<StravaAthlete>('/athlete', accessToken),
    fetchStravaActivitiesPaged(accessToken, STRAVA_SYNC_DAYS),
  ]);

  const dayMap = new Map<string, WearableImportPayload>();

  for (const activity of activities ?? []) {
    const date = dateFromLocalIso(activity.start_date_local);
    const existing = dayMap.get(date) ?? { date };
    const mapped = mapStravaActivity(activity);

    const workouts = existing.workouts ?? [];
    workouts.push(mapped);
    existing.workouts = workouts;

    if (activity.calories != null) {
      existing.activeCalories = (existing.activeCalories ?? 0) + activity.calories;
    }

    dayMap.set(date, existing);
  }

  if (athlete.weight != null) {
    const today = new Date().toISOString().split('T')[0];
    const latest = dayMap.get(today) ?? { date: today };
    latest.bodyMassKg = Math.round(athlete.weight * 10) / 10;
    dayMap.set(today, latest);
  }

  const days = Array.from(dayMap.values()).sort((a, b) => compareIsoDatesDesc(a.date, b.date));
  if (!days.length) {
    await query(
      `UPDATE wearable_connections SET last_sync_at = NOW(), updated_at = NOW()
       WHERE user_id = $1 AND provider = 'strava'`,
      [userId]
    );
    throw new Error(`No Strava activities found in the last ${STRAVA_SYNC_DAYS} days`);
  }

  for (const day of days) {
    await upsertWearableMetrics(userId, normalizeWearablePayload('strava', day));
  }

  await query(
    `UPDATE wearable_connections SET last_sync_at = NOW(), updated_at = NOW()
     WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );

  invalidateStravaRunsCache(userId);
  stravaStatsCache.delete(userId);

  const latest = days[0];
  const draft = inferProfileDraft('strava', latest, days.length);
  draft.name = [athlete.firstname, athlete.lastname].filter(Boolean).join(' ') || null;
  if (athlete.weight != null) {
    draft.weightKg = Math.round(athlete.weight * 10) / 10;
    draft.inferred.weightKg = true;
  }

  invalidateTodayBriefCache(userId);

  return { profileDraft: draft, syncDays: days.length };
}

export async function disconnectStrava(userId: string): Promise<void> {
  const row = await queryOne<WearableConnectionRow>(
    `SELECT access_token_enc FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );

  if (row) {
    try {
      const accessToken = decryptSecret(row.access_token_enc);
      await fetch('https://www.strava.com/oauth/deauthorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: accessToken }),
      });
    } catch {
      // Best-effort revoke; still delete local tokens
    }
    await query(`DELETE FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`, [userId]);
  }
}

export interface StravaRunTotals {
  count: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
}

export interface StravaAthleteRunStats {
  recent4w: StravaRunTotals;
  ytd: StravaRunTotals;
  allTime: StravaRunTotals;
}

interface StravaStatsResponse {
  recent_run_totals?: { count: number; distance: number; moving_time: number; elevation_gain?: number };
  ytd_run_totals?: { count: number; distance: number; moving_time: number; elevation_gain?: number };
  all_run_totals?: { count: number; distance: number; moving_time: number; elevation_gain?: number };
}

function mapStravaRunTotals(
  raw?: { count: number; distance: number; moving_time: number; elevation_gain?: number }
): StravaRunTotals {
  if (!raw) return { count: 0, distanceKm: 0, movingMin: 0, elevationM: 0 };
  return {
    count: raw.count ?? 0,
    distanceKm: Math.round(((raw.distance ?? 0) / 1000) * 10) / 10,
    movingMin: Math.round((raw.moving_time ?? 0) / 60),
    elevationM: Math.round(raw.elevation_gain ?? 0),
  };
}

/** Paginated Strava activities for the last N days (live API). */
export async function listStravaActivities(userId: string, daysBack: number): Promise<StravaActivity[]> {
  const accessToken = await getValidAccessToken(userId);
  return fetchStravaActivitiesPaged(accessToken, daysBack);
}

export function stravaActivityToSession(activity: StravaActivity): CardioSession {
  const mapped = mapStravaActivity(activity);
  return toCardioSession(mapped, dateFromLocalIso(activity.start_date_local));
}

/** Strava athlete run totals (recent 4 weeks, YTD, all-time). Cached 1h per user. */
export async function fetchStravaAthleteRunStats(userId: string): Promise<StravaAthleteRunStats | null> {
  const cached = stravaStatsCache.get(userId);
  if (cached && Date.now() - cached.at < STRAVA_STATS_CACHE_MS) {
    return cached.stats;
  }

  const row = await queryOne<WearableConnectionRow>(
    `SELECT external_user_id FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );
  if (!row?.external_user_id) return null;

  const accessToken = await getValidAccessToken(userId);
  const stats = await stravaFetch<StravaStatsResponse>(
    `/athletes/${row.external_user_id}/stats`,
    accessToken
  );

  const result = {
    recent4w: mapStravaRunTotals(stats.recent_run_totals),
    ytd: mapStravaRunTotals(stats.ytd_run_totals),
    allTime: mapStravaRunTotals(stats.all_run_totals),
  };
  stravaStatsCache.set(userId, { stats: result, at: Date.now() });
  return result;
}

/** Running activities from Strava for the last N days (live API — prefer listStravaRunsCached). */
export async function listStravaRuns(userId: string, daysBack: number): Promise<CardioSession[]> {
  const activities = await listStravaActivities(userId, daysBack);
  return activities
    .filter((a) => isRunSport(activitySportLabel(a)))
    .map(stravaActivityToSession)
    .sort((a, b) => compareIsoDatesDesc(a.date, b.date) || (b.startTimeLocal ?? '').localeCompare(a.startTimeLocal ?? ''));
}

/** Cached Strava runs for dashboard — live API source of truth, 10 min TTL per user/range. */
export async function listStravaRunsCached(userId: string, daysBack: number): Promise<CardioSession[]> {
  const key = `${userId}:${daysBack}`;
  const hit = stravaRunsCache.get(key);
  if (hit && Date.now() - hit.at < STRAVA_RUNS_CACHE_MS) {
    return hit.runs;
  }
  const runs = await listStravaRuns(userId, daysBack);
  stravaRunsCache.set(key, { runs, at: Date.now() });
  return runs;
}
