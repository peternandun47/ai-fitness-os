import { query, queryOne } from '../db/client';
import { listWearableProviders, type WearableProviderId } from './wearable-import';
import { getWhoopConnectionStatus } from './whoop';
import { getStravaConnectionStatus } from './strava';

export interface IntegrationCard {
  id: WearableProviderId;
  name: string;
  description: string;
  category: 'recovery' | 'activity' | 'health';
  available: boolean;
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  note?: string;
  connectType: 'oauth' | 'import' | 'mobile';
}

const CATEGORY: Record<WearableProviderId, IntegrationCard['category']> = {
  whoop: 'recovery',
  strava: 'activity',
  healthkit: 'health',
  garmin: 'health',
  oura: 'recovery',
  fitbit: 'health',
};

export async function getIntegrationsBoard(userId: string): Promise<IntegrationCard[]> {
  const providers = listWearableProviders();
  const [whoop, strava, connections] = await Promise.all([
    getWhoopConnectionStatus(userId),
    getStravaConnectionStatus(userId),
    query<{ provider: string; connected_at: string; last_sync_at: string | null }>(
      `SELECT provider, connected_at, last_sync_at FROM wearable_connections WHERE user_id = $1`,
      [userId]
    ),
  ]);

  const connMap = new Map(connections.map((c) => [c.provider, c]));

  return providers.map((p) => {
    let connected = false;
    let configured = p.available;
    let connectedAt: string | null = null;
    let lastSyncAt: string | null = null;
    let connectType: IntegrationCard['connectType'] = 'import';

    if (p.id === 'whoop') {
      connected = whoop.connected;
      configured = whoop.configured;
      connectedAt = whoop.connectedAt;
      lastSyncAt = whoop.lastSyncAt;
      connectType = 'oauth';
    } else if (p.id === 'strava') {
      connected = strava.connected;
      configured = strava.configured;
      connectedAt = strava.connectedAt;
      lastSyncAt = strava.lastSyncAt;
      connectType = 'oauth';
    } else if (p.id === 'healthkit') {
      connectType = 'mobile';
      const row = connMap.get('healthkit');
      connected = Boolean(row);
      connectedAt = row?.connected_at ?? null;
      lastSyncAt = row?.last_sync_at ?? null;
    } else {
      const row = connMap.get(p.id);
      connected = Boolean(row);
      connectedAt = row?.connected_at ?? null;
      lastSyncAt = row?.last_sync_at ?? null;
    }

    return {
      id: p.id,
      name: p.name,
      description: p.description,
      category: CATEGORY[p.id],
      available: p.available,
      configured,
      connected,
      connectedAt,
      lastSyncAt,
      note: p.note,
      connectType,
    };
  });
}
