import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  resetSession,
  type IntegrationCard,
  type WearableProviderId,
} from '../lib/api';
import { getStoredTheme, setTheme, type Theme } from '../lib/theme';

function formatWhen(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleString();
}

function categoryLabel(c: IntegrationCard['category']) {
  if (c === 'recovery') return 'Recovery';
  if (c === 'activity') return 'Activity';
  return 'Health';
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const [integrations, setIntegrations] = useState<IntegrationCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { integrations: list } = await api.getIntegrations();
    setIntegrations(list);
  }, []);

  useEffect(() => {
    refresh()
      .catch((e) => setMsg(String(e)))
      .finally(() => setLoading(false));

    const params = new URLSearchParams(window.location.search);
    if (params.get('whoop') === 'connected') {
      api.syncWhoop().then(refresh);
      setMsg('WHOOP connected successfully.');
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('whoop') === 'error') {
      setMsg(decodeURIComponent(params.get('message') ?? 'WHOOP connection failed'));
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('strava') === 'connected') {
      api.syncStrava().then(refresh);
      setMsg('Strava connected successfully.');
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('strava') === 'error') {
      setMsg(decodeURIComponent(params.get('message') ?? 'Strava connection failed'));
      window.history.replaceState({}, '', '/settings');
    }
  }, [refresh]);

  const connected = integrations.filter((i) => i.connected);
  const available = integrations.filter((i) => !i.connected);

  const pickTheme = (t: Theme) => {
    setTheme(t);
    setThemeState(t);
  };

  const connectOAuth = async (id: 'whoop' | 'strava') => {
    const { url } =
      id === 'whoop'
        ? await api.getWhoopConnectUrl('/settings')
        : await api.getStravaConnectUrl('/settings');
    window.location.href = url;
  };

  const disconnect = async (id: 'whoop' | 'strava') => {
    setBusy(id);
    try {
      if (id === 'whoop') await api.disconnectWhoop();
      else await api.disconnectStrava();
      await refresh();
      setMsg(`${id === 'whoop' ? 'WHOOP' : 'Strava'} disconnected.`);
    } finally {
      setBusy(null);
    }
  };

  const sync = async (id: 'whoop' | 'strava') => {
    setBusy(id);
    try {
      if (id === 'whoop') await api.syncWhoop();
      else await api.syncStrava();
      await refresh();
      setMsg(`${id === 'whoop' ? 'WHOOP' : 'Strava'} synced.`);
    } finally {
      setBusy(null);
    }
  };

  const demoImport = async (id: WearableProviderId) => {
    setBusy(id);
    try {
      await api.importWearable(id);
      await refresh();
      setMsg(`${id} demo data imported.`);
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(null);
    }
  };

  const renderActions = (item: IntegrationCard) => {
    if (!item.configured && item.connectType === 'oauth') {
      return <span className="integration-status integration-unavailable">Not configured on server</span>;
    }

    if (item.connected) {
      return (
        <div className="integration-actions">
          {(item.id === 'whoop' || item.id === 'strava') && (
            <>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy === item.id} onClick={() => sync(item.id as 'whoop' | 'strava')}>
                Sync now
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy === item.id} onClick={() => disconnect(item.id as 'whoop' | 'strava')}>
                Disconnect
              </button>
            </>
          )}
        </div>
      );
    }

    if (item.connectType === 'oauth' && item.configured) {
      return (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => connectOAuth(item.id as 'whoop' | 'strava')}>
          Connect
        </button>
      );
    }

    if (item.connectType === 'mobile') {
      return <span className="integration-status">Connect via iOS app</span>;
    }

    if (item.available) {
      return (
        <button type="button" className="btn btn-outline btn-sm" disabled={busy === item.id} onClick={() => demoImport(item.id)}>
          Import demo data
        </button>
      );
    }

    return <span className="integration-status integration-unavailable">Coming soon</span>;
  };

  return (
    <div className="settings-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1 className="page-title">Integrations & app</h1>
          <p className="page-subtitle">
            Connect wearables and apps.{' '}
            <Link to="/profile">Edit profile & goals →</Link>
          </p>
        </div>
      </header>

      {msg && (
        <div className={`alert ${msg.includes('failed') || msg.startsWith('Error') ? 'alert-error' : 'alert-success'}`}>
          {msg}
        </div>
      )}

      {loading ? (
        <div className="card"><p style={{ margin: 0 }}>Loading integrations…</p></div>
      ) : (
        <>
          <section className="integrations-section">
            <h2 className="integrations-section-title">Connected</h2>
            {connected.length === 0 ? (
              <div className="card integration-empty">
                <p>No integrations connected yet. Link WHOOP or Strava below, or import demo data for other providers.</p>
              </div>
            ) : (
              <div className="integration-grid">
                {connected.map((item) => (
                  <IntegrationCardView key={item.id} item={item} actions={renderActions(item)} />
                ))}
              </div>
            )}
          </section>

          <section className="integrations-section">
            <h2 className="integrations-section-title">Available to connect</h2>
            <div className="integration-grid">
              {available.map((item) => (
                <IntegrationCardView key={item.id} item={item} actions={renderActions(item)} />
              ))}
            </div>
          </section>
        </>
      )}

      <div className="settings-footer-grid">
      <div className="card">
        <div className="card-title">Account</div>
        <p className="settings-card-desc">
          Re-run onboarding to connect a wearable during setup or reset baseline stats.
        </p>
        <button type="button" className="btn btn-outline btn-block" onClick={() => navigate('/onboarding')}>
          Run setup wizard
        </button>
        <button
          type="button"
          className="btn btn-outline btn-block"
          style={{ marginTop: '0.5rem' }}
          onClick={async () => {
            await resetSession();
            navigate('/onboarding');
          }}
        >
          Start fresh account
        </button>
      </div>

      <div className="card">
        <div className="card-title">Appearance</div>
        <div className="theme-options">
          {(['light', 'dark', 'system'] as Theme[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`theme-option${theme === t ? ' selected' : ''}`}
              onClick={() => pickTheme(t)}
            >
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-title">Privacy</div>
        <Link to="/privacy" className="dash-empty-link">Privacy policy →</Link>
      </div>
      </div>
    </div>
  );
}

function IntegrationCardView({ item, actions }: { item: IntegrationCard; actions: ReactNode }) {
  const initial = item.name.slice(0, 1);
  return (
    <article className={`integration-card integration-card-${item.category}${item.connected ? ' integration-card-connected' : ''}`}>
      <div className="integration-card-top">
        <div className={`integration-logo integration-logo-${item.id}`}>{initial}</div>
        <div className="integration-card-meta">
          <div className="integration-card-head">
            <span className="integration-category">{categoryLabel(item.category)}</span>
            {item.connected && <span className="integration-badge">Connected</span>}
          </div>
          <h3 className="integration-name">{item.name}</h3>
        </div>
      </div>
      <p className="integration-desc">{item.description}</p>
      {item.note && <p className="integration-note">{item.note}</p>}
      {item.connected && item.lastSyncAt && (
        <p className="integration-sync">Last sync {formatWhen(item.lastSyncAt)}</p>
      )}
      <div className="integration-card-foot">{actions}</div>
    </article>
  );
}
