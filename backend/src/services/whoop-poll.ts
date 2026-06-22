import { query } from '../db/client';
import { syncWhoopData } from './whoop';

export function getWhoopPollIntervalMinutes(): number {
  const raw = process.env.WHOOP_POLL_INTERVAL_MINUTES;
  if (raw === undefined || raw === '') return 3;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : 3;
}

export async function pollAllWhoopConnections(): Promise<{ synced: number; failed: number }> {
  const rows = await query<{ user_id: string }>(
    `SELECT user_id FROM wearable_connections WHERE provider = 'whoop'`
  );

  let synced = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      await syncWhoopData(row.user_id);
      synced++;
    } catch (e) {
      failed++;
      console.warn(`WHOOP poll failed for user ${row.user_id}:`, e);
    }
  }

  return { synced, failed };
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

export function startWhoopPolling(): void {
  const minutes = getWhoopPollIntervalMinutes();
  if (minutes <= 0) {
    console.log('WHOOP polling off — use Settings → Sync now, or set WHOOP_POLL_INTERVAL_MINUTES');
    return;
  }

  const ms = minutes * 60 * 1000;
  console.log(`WHOOP polling every ${minutes} minute(s) for connected users`);

  const run = () => {
    void pollAllWhoopConnections().then(({ synced, failed }) => {
      if (synced > 0 || failed > 0) {
        console.log(`WHOOP poll done: ${synced} synced, ${failed} failed`);
      }
    });
  };

  // Initial poll shortly after boot (stagger so API is ready)
  setTimeout(run, 5_000);
  pollTimer = setInterval(run, ms);
}

export function stopWhoopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** Sync if connected and last sync older than maxAgeSeconds. */
export async function syncWhoopIfStale(
  userId: string,
  maxAgeSeconds = 90
): Promise<{ synced: boolean; reason: string }> {
  const row = await query<{ last_sync_at: string | null }>(
    `SELECT last_sync_at FROM wearable_connections WHERE user_id = $1 AND provider = 'whoop'`,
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

  await syncWhoopData(userId);
  return { synced: true, reason: 'stale' };
}
