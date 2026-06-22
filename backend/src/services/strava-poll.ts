import { query } from '../db/client';
import { syncStravaData } from './strava';

export function getStravaPollIntervalMinutes(): number {
  const raw = process.env.STRAVA_POLL_INTERVAL_MINUTES;
  if (raw === undefined || raw === '') return 15;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : 15;
}

export async function pollAllStravaConnections(): Promise<{ synced: number; failed: number }> {
  const rows = await query<{ user_id: string }>(
    `SELECT user_id FROM wearable_connections WHERE provider = 'strava'`
  );

  let synced = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      await syncStravaData(row.user_id);
      synced++;
    } catch (e) {
      failed++;
      console.warn(`Strava poll failed for user ${row.user_id}:`, e);
    }
  }

  return { synced, failed };
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

export function startStravaPolling(): void {
  const minutes = getStravaPollIntervalMinutes();
  if (minutes <= 0) {
    console.log('Strava polling off — use Settings → Sync now, or set STRAVA_POLL_INTERVAL_MINUTES');
    return;
  }

  const ms = minutes * 60 * 1000;
  console.log(`Strava polling every ${minutes} minute(s) for connected users`);

  const run = () => {
    void pollAllStravaConnections().then(({ synced, failed }) => {
      if (synced > 0 || failed > 0) {
        console.log(`Strava poll done: ${synced} synced, ${failed} failed`);
      }
    });
  };

  setTimeout(run, 10_000);
  pollTimer = setInterval(run, ms);
}

export function stopStravaPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export async function syncStravaIfStale(
  userId: string,
  maxAgeSeconds = 300
): Promise<{ synced: boolean; reason: string }> {
  const row = await query<{ last_sync_at: string | null }>(
    `SELECT last_sync_at FROM wearable_connections WHERE user_id = $1 AND provider = 'strava'`,
    [userId]
  );
  if (!row.length) {
    return { synced: false, reason: 'not_connected' };
  }

  const last = row[0].last_sync_at ? new Date(row[0].last_sync_at).getTime() : 0;
  const ageMs = Date.now() - last;
  if (last > 0 && ageMs < maxAgeSeconds * 1000) {
    return { synced: false, reason: 'fresh' };
  }

  await syncStravaData(userId);
  return { synced: true, reason: 'stale' };
}
