import { encryptSecret, decryptSecret, generateOAuthState } from './token-crypto';
import * as crypto from 'crypto';
import { query, queryOne } from '../db/client';
import {
  inferProfileDraft,
  normalizeWearablePayload,
  type ProfileDraft,
  type WearableImportPayload,
} from './wearable-import';
import { upsertWearableMetrics } from './healthkit';
import { compareIsoDatesDesc, toIsoDateString } from '../utils/dates';
import { invalidateTodayBriefCache } from './today-insights-llm';
import { whoopMetricDate } from './whoop-strain';
import { getWhoopDayDetail } from './whoop-detail';
import { parseWhoopZoneDurations } from './hr-zones';

const WHOOP_API = 'https://api.prod.whoop.com';
const AUTH_URL = `${WHOOP_API}/oauth/oauth2/auth`;
const TOKEN_URL = `${WHOOP_API}/oauth/oauth2/token`;

const WHOOP_SCOPES = [
  'read:recovery',
  'read:cycles',
  'read:sleep',
  'read:workout',
  'read:profile',
  'read:body_measurement',
  'offline',
].join(' ');

export interface WhoopConfig {
  configured: boolean;
  clientId: string | null;
  redirectUri: string;
}

export interface WhoopConnectionStatus {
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

interface WhoopTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
  token_type: string;
}

export function getWhoopConfig(): WhoopConfig {
  const clientId = process.env.WHOOP_CLIENT_ID ?? null;
  const redirectUri =
    process.env.WHOOP_REDIRECT_URI ?? 'http://localhost:3001/api/wearables/whoop/callback';
  return {
    configured: Boolean(clientId && process.env.WHOOP_CLIENT_SECRET),
    clientId,
    redirectUri,
  };
}

function appBaseUrl(): string {
  return process.env.APP_URL ?? 'http://localhost:5173';
}

async function whoopFetch<T>(path: string, accessToken: string, queryParams?: Record<string, string>): Promise<T> {
  const url = new URL(`${WHOOP_API}${path}`);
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
    throw new Error(`WHOOP API ${path} failed (${res.status}): ${body}`);
  }
  return res.json() as Promise<T>;
}

async function exchangeToken(body: Record<string, string>): Promise<WhoopTokenResponse> {
  const config = getWhoopConfig();
  if (!config.clientId || !process.env.WHOOP_CLIENT_SECRET) {
    throw new Error('WHOOP is not configured on the server');
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: process.env.WHOOP_CLIENT_SECRET,
      ...body,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WHOOP token exchange failed (${res.status}): ${err}`);
  }
  return res.json() as Promise<WhoopTokenResponse>;
}

async function saveConnection(
  userId: string,
  tokens: WhoopTokenResponse,
  externalUserId?: string | null
): Promise<void> {
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
  await query(
    `INSERT INTO wearable_connections
      (user_id, provider, external_user_id, access_token_enc, refresh_token_enc, token_expires_at, scopes, connected_at)
     VALUES ($1, 'whoop', $2, $3, $4, $5, $6, NOW())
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
      tokens.scope ? tokens.scope.split(' ') : WHOOP_SCOPES.split(' '),
    ]
  );
}

export async function getWhoopConnectionStatus(userId: string): Promise<WhoopConnectionStatus> {
  const config = getWhoopConfig();
  const row = await queryOne<WearableConnectionRow>(
    `SELECT * FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`,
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

export async function startWhoopOAuth(userId: string, redirectPath = '/onboarding'): Promise<string> {
  const config = getWhoopConfig();
  if (!config.configured || !config.clientId) {
    throw new Error('WHOOP OAuth is not configured. Set WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET.');
  }

  const state = generateOAuthState();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    `INSERT INTO oauth_states (state, user_id, provider, redirect_path, expires_at)
     VALUES ($1, $2, 'whoop', $3, $4)`,
    [state, userId, redirectPath, expiresAt.toISOString()]
  );

  const url = new URL(AUTH_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('scope', WHOOP_SCOPES);
  url.searchParams.set('state', state);
  return url.toString();
}

export async function completeWhoopOAuth(code: string, state: string): Promise<string> {
  const oauthState = await queryOne<{
    user_id: string;
    redirect_path: string;
    expires_at: string;
  }>(
    `SELECT user_id, redirect_path, expires_at FROM oauth_states WHERE state = $1 AND provider = 'whoop'`,
    [state]
  );

  if (!oauthState) throw new Error('Invalid or expired OAuth state');
  if (new Date(oauthState.expires_at) < new Date()) {
    await query('DELETE FROM oauth_states WHERE state = $1', [state]);
    throw new Error('OAuth state expired. Try connecting again.');
  }

  const config = getWhoopConfig();
  const tokens = await exchangeToken({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
  });

  const profile = await whoopFetch<{ user_id: number; first_name?: string; last_name?: string }>(
    '/developer/v2/user/profile/basic',
    tokens.access_token
  );

  await saveConnection(oauthState.user_id, tokens, String(profile.user_id));
  await query('DELETE FROM oauth_states WHERE state = $1', [state]);

  try {
    await syncWhoopData(oauthState.user_id);
  } catch (e) {
    console.warn('WHOOP initial sync failed:', e);
  }

  const redirect = new URL(oauthState.redirect_path, appBaseUrl());
  redirect.searchParams.set('whoop', 'connected');
  return redirect.toString();
}

async function getValidAccessToken(userId: string): Promise<string> {
  const row = await queryOne<WearableConnectionRow>(
    `SELECT * FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`,
    [userId]
  );
  if (!row) throw new Error('WHOOP is not connected');

  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at) : null;
  const stillValid = expiresAt && expiresAt.getTime() > Date.now() + 60_000;

  if (stillValid) {
    return decryptSecret(row.access_token_enc);
  }

  if (!row.refresh_token_enc) {
    throw new Error('WHOOP session expired. Reconnect your account.');
  }

  const tokens = await exchangeToken({
    grant_type: 'refresh_token',
    refresh_token: decryptSecret(row.refresh_token_enc),
    scope: 'offline',
  });

  await saveConnection(userId, tokens, row.external_user_id);
  return tokens.access_token;
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function dateFromIso(iso: string): string {
  return iso.split('T')[0];
}

/** WHOOP day strain lives on the cycle. Today's cycle is usually still in progress. */
export function shouldImportWhoopCycleStrain(cycle: WhoopCycleRecord): boolean {
  if (cycle.score_state === 'UNSCORABLE') return false;
  const strain = cycle.score?.strain;
  return strain != null && Number.isFinite(strain);
}

export function whoopCycleMetricDate(cycle: WhoopCycleRecord): string {
  return whoopMetricDate(cycle.start, cycle.timezone_offset);
}

/** Copy open-cycle strain onto the in-progress WHOOP day (not the next calendar day). */
export function applyOpenCycleStrainToToday(
  dayMap: Map<string, WearableImportPayload>,
  cycles: WhoopCycleRecord[]
): void {
  for (const c of cycles) {
    if (c.end) continue;
    if (!shouldImportWhoopCycleStrain(c)) continue;

    const strain = c.score!.strain!;
    const kcal = kjToKcal(c.score!.kilojoule);
    const cycleDate = whoopCycleMetricDate(c);
    const whoopToday = whoopMetricDate(new Date().toISOString(), c.timezone_offset);

    const cycleEntry = dayMap.get(cycleDate) ?? { date: cycleDate };
    cycleEntry.strainScore = strain;
    if (kcal != null) cycleEntry.activeCalories = kcal;
    dayMap.set(cycleDate, cycleEntry);

    if (whoopToday !== cycleDate) {
      const todayEntry = dayMap.get(whoopToday) ?? { date: whoopToday };
      todayEntry.strainScore = strain;
      dayMap.set(whoopToday, todayEntry);
    }
  }
}

export function mergeWhoopCycleIntoDayMap(
  dayMap: Map<string, WearableImportPayload>,
  cycle: WhoopCycleRecord
): void {
  if (!shouldImportWhoopCycleStrain(cycle)) return;
  const date = whoopCycleMetricDate(cycle);
  const existing = dayMap.get(date) ?? { date };
  existing.strainScore = cycle.score!.strain;
  const kcal = kjToKcal(cycle.score!.kilojoule);
  if (kcal != null) existing.activeCalories = kcal;
  dayMap.set(date, existing);
}

interface WhoopRecoveryRecord {
  created_at: string;
  score_state: string;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
  };
}

interface WhoopCycleRecord {
  id: number;
  start: string;
  end?: string;
  score_state: string;
  timezone_offset?: string;
  score?: { strain?: number; kilojoule?: number };
}

interface WhoopSleepRecord {
  start: string;
  end: string;
  score_state: string;
  score?: {
    stage_summary?: {
      total_in_bed_time_milli?: number;
      total_awake_time_milli?: number;
      total_light_sleep_time_milli?: number;
      total_slow_wave_sleep_time_milli?: number;
      total_rem_sleep_time_milli?: number;
    };
    sleep_performance_percentage?: number;
  };
}

interface WhoopWorkoutRecord {
  id?: string;
  start: string;
  end: string;
  score_state?: string;
  score?: {
    strain?: number;
    kilojoule?: number;
    average_heart_rate?: number;
    max_heart_rate?: number;
    distance_meter?: number;
    zone_durations?: {
      zone_zero_milli?: number;
      zone_one_milli?: number;
      zone_two_milli?: number;
      zone_three_milli?: number;
      zone_four_milli?: number;
      zone_five_milli?: number;
    };
  };
  sport_name?: string;
  timezone_offset?: string;
}

function mapWhoopWorkoutRecord(w: WhoopWorkoutRecord): NonNullable<WearableImportPayload['workouts']>[number] {
  const durationMin = Math.max(
    1,
    Math.round((new Date(w.end).getTime() - new Date(w.start).getTime()) / 60_000)
  );
  const scored = w.score_state === 'SCORED' && w.score;
  const zoneDurations = scored ? parseWhoopZoneDurations(w.score!.zone_durations) : null;
  const distanceKm =
    scored && w.score!.distance_meter != null && w.score!.distance_meter > 0
      ? Math.round((w.score!.distance_meter / 1000) * 10) / 10
      : undefined;
  return {
    whoopId: w.id,
    scoreState: w.score_state,
    type: w.sport_name ?? 'workout',
    durationMin,
    calories: scored ? kjToKcal(w.score!.kilojoule) : undefined,
    kilojoules: scored ? w.score!.kilojoule : undefined,
    strain: scored ? w.score!.strain : undefined,
    avgHr: scored ? w.score!.average_heart_rate : undefined,
    maxHr: scored ? w.score!.max_heart_rate : undefined,
    startTimeLocal: w.start,
    distanceKm,
    zoneDurations: zoneDurations ?? undefined,
  };
}

/** Keep scored strain/HR if WHOOP re-sync is still PENDING_SCORE for the same workout. */
function mergeWhoopWorkoutLists(
  existing: NonNullable<WearableImportPayload['workouts']>,
  incoming: NonNullable<WearableImportPayload['workouts']>
): NonNullable<WearableImportPayload['workouts']> {
  const byId = new Map<string, NonNullable<WearableImportPayload['workouts']>[number]>();
  const noId: NonNullable<WearableImportPayload['workouts']> = [];

  for (const w of existing) {
    if (w.whoopId) byId.set(w.whoopId, w);
    else noId.push(w);
  }

  for (const w of incoming) {
    if (!w.whoopId) {
      noId.push(w);
      continue;
    }
    const prev = byId.get(w.whoopId);
    if (!prev || w.scoreState === 'SCORED' || w.strain != null) {
      byId.set(w.whoopId, w);
      continue;
    }
    byId.set(w.whoopId, {
      ...w,
      strain: prev.strain ?? w.strain,
      avgHr: prev.avgHr ?? w.avgHr,
      maxHr: prev.maxHr ?? w.maxHr,
      calories: prev.calories ?? w.calories,
      kilojoules: prev.kilojoules ?? w.kilojoules,
    });
  }

  return [...noId, ...Array.from(byId.values())];
}

async function loadExistingWhoopWorkoutsByDay(
  userId: string,
  startDate: string
): Promise<Map<string, NonNullable<WearableImportPayload['workouts']>>> {
  const rows = await query<{ metric_date: string; workouts_imported_json: WearableImportPayload['workouts'] | null }>(
    `SELECT metric_date, workouts_imported_json
     FROM wearable_daily_metrics
     WHERE user_id = $1 AND source = 'whoop' AND metric_date >= $2`,
    [userId, startDate.split('T')[0]]
  );
  const map = new Map<string, NonNullable<WearableImportPayload['workouts']>>();
  for (const row of rows) {
    const d = toIsoDateString(row.metric_date);
    map.set(d, row.workouts_imported_json ?? []);
  }
  return map;
}

function msToMin(ms?: number): number | null {
  if (ms == null) return null;
  return Math.round(ms / 60_000);
}

function sleepStagesFromRecord(sleep: WhoopSleepRecord): WearableImportPayload['sleepStages'] | undefined {
  const summary = sleep.score?.stage_summary;
  if (!summary?.total_in_bed_time_milli) return undefined;
  return {
    remMin: msToMin(summary.total_rem_sleep_time_milli),
    deepMin: msToMin(summary.total_slow_wave_sleep_time_milli),
    lightMin: msToMin(summary.total_light_sleep_time_milli),
    awakeMin: msToMin(summary.total_awake_time_milli),
    inBedMin: msToMin(summary.total_in_bed_time_milli),
  };
}

function sleepMinutesFromRecord(sleep: WhoopSleepRecord): number | undefined {
  const summary = sleep.score?.stage_summary;
  if (!summary?.total_in_bed_time_milli) return undefined;
  const awake = summary.total_awake_time_milli ?? 0;
  const asleepMs = summary.total_in_bed_time_milli - awake;
  return Math.round(asleepMs / 60_000);
}

function kjToKcal(kj?: number): number | undefined {
  if (kj == null) return undefined;
  return Math.round(kj / 4.184);
}

export async function syncWhoopData(userId: string): Promise<{ profileDraft: ProfileDraft; syncDays: number }> {
  const accessToken = await getValidAccessToken(userId);
  const start = isoDaysAgo(14);

  const [profile, body, recoveries, cycles, sleeps, workouts] = await Promise.all([
    whoopFetch<{ first_name?: string; last_name?: string }>('/developer/v2/user/profile/basic', accessToken),
    whoopFetch<{ height_meter?: number; weight_kilogram?: number }>(
      '/developer/v2/user/measurement/body',
      accessToken
    ).catch(() => ({ height_meter: undefined, weight_kilogram: undefined })),
    whoopFetch<{ records: WhoopRecoveryRecord[] }>('/developer/v2/recovery', accessToken, {
      start,
      limit: '25',
    }),
    whoopFetch<{ records: WhoopCycleRecord[] }>('/developer/v2/cycle', accessToken, { start, limit: '25' }),
    whoopFetch<{ records: WhoopSleepRecord[] }>('/developer/v2/activity/sleep', accessToken, {
      start,
      limit: '25',
    }),
    whoopFetch<{ records: WhoopWorkoutRecord[] }>('/developer/v2/activity/workout', accessToken, {
      start,
      limit: '25',
    }),
  ]);

  const dayMap = new Map<string, WearableImportPayload>();

  for (const r of recoveries.records ?? []) {
    if (r.score_state !== 'SCORED' || !r.score) continue;
    const date = dateFromIso(r.created_at);
    const existing = dayMap.get(date) ?? { date };
    existing.recoveryScore = r.score.recovery_score;
    existing.restingHeartRate = r.score.resting_heart_rate;
    const hrv = r.score.hrv_rmssd_milli != null ? Math.round(r.score.hrv_rmssd_milli) : undefined;
    existing.hrvRmssd = hrv;
    existing.hrvSdnn = hrv;
    dayMap.set(date, existing);
  }

  for (const c of cycles.records ?? []) {
    mergeWhoopCycleIntoDayMap(dayMap, c);
  }
  applyOpenCycleStrainToToday(dayMap, cycles.records ?? []);

  for (const s of sleeps.records ?? []) {
    if (s.score_state !== 'SCORED') continue;
    const date = dateFromIso(s.end || s.start);
    const existing = dayMap.get(date) ?? { date };
    existing.sleepMinutes = sleepMinutesFromRecord(s);
    existing.sleepScore = s.score?.sleep_performance_percentage;
    existing.sleepStages = sleepStagesFromRecord(s);
    dayMap.set(date, existing);
  }

  const workoutsByDay = new Map<string, WearableImportPayload['workouts']>();
  const existingWorkoutsByDay = await loadExistingWhoopWorkoutsByDay(userId, start);
  for (const w of workouts.records ?? []) {
    const date = whoopMetricDate(w.start, w.timezone_offset);
    const list = workoutsByDay.get(date) ?? [];
    list.push(mapWhoopWorkoutRecord(w));
    workoutsByDay.set(date, list);
  }

  for (const [date, list] of Array.from(workoutsByDay.entries())) {
    const existing: WearableImportPayload = dayMap.get(date) ?? { date };
    const prior = existingWorkoutsByDay.get(date) ?? existing.workouts ?? [];
    existing.workouts = mergeWhoopWorkoutLists(prior, list ?? []);
    dayMap.set(date, existing);
  }

  if (body.weight_kilogram != null) {
    const today = new Date().toISOString().split('T')[0];
    const latest = dayMap.get(today) ?? { date: today };
    latest.bodyMassKg = Math.round(body.weight_kilogram * 10) / 10;
    dayMap.set(today, latest);
  }

  const days = Array.from(dayMap.values()).sort((a, b) => compareIsoDatesDesc(a.date, b.date));
  if (!days.length) {
    throw new Error('No WHOOP data found for the last 7 days');
  }

  for (const day of days) {
    await upsertWearableMetrics(userId, normalizeWearablePayload('whoop', day));
  }

  invalidateTodayBriefCache(userId);

  await query(
    `UPDATE wearable_connections SET last_sync_at = NOW(), updated_at = NOW()
     WHERE user_id = $1 AND provider = 'whoop'`,
    [userId]
  );

  const latest = days[0];
  const draft = inferProfileDraft('whoop', latest, days.length);
  draft.name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || null;
  if (body.height_meter != null) {
    draft.heightCm = Math.round(body.height_meter * 100);
  }
  if (body.weight_kilogram != null) {
    draft.weightKg = Math.round(body.weight_kilogram * 10) / 10;
    draft.inferred.weightKg = true;
  }

  return { profileDraft: draft, syncDays: days.length };
}

export async function getWhoopStrainDiagnostics(
  userId: string,
  date: string,
  opts?: { hadUserHeader?: boolean }
) {
  const [conn, row, detail] = await Promise.all([
    getWhoopConnectionStatus(userId),
    queryOne<{
      strain_score: number | null;
      recovery_score: number | null;
      updated_at: string;
    }>(
      `SELECT strain_score, recovery_score, updated_at
       FROM wearable_daily_metrics
       WHERE user_id = $1 AND metric_date = $2 AND source = 'whoop'
       ORDER BY updated_at DESC LIMIT 1`,
      [userId, date]
    ),
    getWhoopDayDetail(userId, date),
  ]);

  const workouts = detail?.workouts ?? [];
  const { resolveDisplayStrain, sumWorkoutStrains } = await import('./whoop-strain');
  const displayStrain = resolveDisplayStrain(row?.strain_score, workouts);
  const workoutStrainSum = sumWorkoutStrains(workouts);

  let hint: string;
  if (!opts?.hadUserHeader) {
    hint =
      'This request had no app session (missing X-User-Id). Open the app at /settings. Do not paste the API URL in the browser bar.';
  } else if (!conn.configured) {
    hint = 'WHOOP OAuth is not configured on the server (WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET).';
  } else if (!conn.connected) {
    hint = 'Connect WHOOP in Settings, then tap Sync.';
  } else if (!conn.lastSyncAt) {
    hint = 'WHOOP is connected but never synced. Tap Sync in Settings.';
  } else if (!row) {
    hint = 'No WHOOP row for this date. Run Sync; check that your band has recent data.';
  } else if (row.strain_score == null) {
    hint =
      workoutStrainSum != null
        ? `Day cycle strain not scored yet. Workout strains sum to ${workoutStrainSum} but WHOOP day strain is separate. Sync again after the cycle closes.`
        : 'WHOOP has not scored day strain yet (cycle in progress or pending). Sync again in a few minutes.';
  } else {
    hint = 'Day strain from WHOOP cycle (not a sum of workout strains).';
  }

  return {
    connected: conn.connected,
    configured: conn.configured,
    userIdShort: userId.slice(0, 8),
    sessionFromApp: opts?.hadUserHeader ?? false,
    lastSyncAt: conn.lastSyncAt,
    date,
    dbStrain: row?.strain_score ?? null,
    dbRecovery: row?.recovery_score ?? null,
    metricsUpdatedAt: row?.updated_at ?? null,
    workoutCount: workouts.length,
    workoutsWithStrain: workouts.filter((w) => w.strain != null).length,
    workoutStrainSum,
    workouts: workouts.map((w) => ({
      type: w.type,
      durationMin: w.durationMin,
      strain: w.strain,
    })),
    displayStrain,
    hint,
  };
}

export async function disconnectWhoop(userId: string): Promise<void> {
  const row = await queryOne<WearableConnectionRow>(
    `SELECT access_token_enc FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`,
    [userId]
  );

  if (row) {
    try {
      const accessToken = decryptSecret(row.access_token_enc);
      await fetch(`${WHOOP_API}/developer/v2/user/access`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      // Best-effort revoke; still delete local tokens
    }
    await query(`DELETE FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`, [userId]);
  }
}

export type WhoopWebhookEventType =
  | 'workout.updated'
  | 'workout.deleted'
  | 'sleep.updated'
  | 'sleep.deleted'
  | 'recovery.updated'
  | 'recovery.deleted';

export interface WhoopWebhookPayload {
  user_id: number;
  id: number | string;
  type: WhoopWebhookEventType;
  trace_id: string;
}

function verifyWhoopWebhookSignature(
  timestamp: string,
  rawBody: Buffer,
  signature: string
): boolean {
  const secret = process.env.WHOOP_CLIENT_SECRET;
  if (!secret) return false;

  const payload = `${timestamp}${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function getUserIdByWhoopExternalId(whoopUserId: number): Promise<string | null> {
  const row = await queryOne<{ user_id: string }>(
    `SELECT user_id FROM wearable_connections WHERE provider = 'whoop' AND external_user_id = $1`,
    [String(whoopUserId)]
  );
  return row?.user_id ?? null;
}

async function processWhoopWebhook(event: WhoopWebhookPayload): Promise<void> {
  const userId = await getUserIdByWhoopExternalId(event.user_id);
  if (!userId) {
    console.warn(`WHOOP webhook: no local user for WHOOP user_id=${event.user_id}`);
    return;
  }

  if (event.type.endsWith('.deleted')) {
    console.info(`WHOOP webhook ${event.type} trace=${event.trace_id} - skipped (delete handling TBD)`);
    return;
  }

  await syncWhoopData(userId);
  console.info(`WHOOP webhook processed ${event.type} user=${userId} trace=${event.trace_id}`);
}

/** Verify signature, respond fast - processing runs async (WHOOP best practice). */
export function receiveWhoopWebhook(
  rawBody: Buffer,
  signature: string | undefined,
  timestamp: string | undefined
): void {
  if (!getWhoopConfig().configured) {
    throw new Error('WHOOP is not configured');
  }

  if (!signature || !timestamp) {
    throw new Error('Missing WHOOP webhook signature headers');
  }

  if (!verifyWhoopWebhookSignature(timestamp, rawBody, signature)) {
    throw new Error('Invalid WHOOP webhook signature');
  }

  let event: WhoopWebhookPayload;
  try {
    event = JSON.parse(rawBody.toString('utf8')) as WhoopWebhookPayload;
  } catch {
    throw new Error('Invalid WHOOP webhook JSON body');
  }

  if (!event.user_id || !event.type || !event.trace_id) {
    throw new Error('Invalid WHOOP webhook payload');
  }

  void processWhoopWebhook(event).catch((err) => {
    console.error('WHOOP webhook async processing failed:', err);
  });
}
