import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  getUserId,
  resetSession,
  signOut,
  type AuthMe,
  type IntegrationCard,
  type WearableProviderId,
  type WhoopStrainDebugResponse,
} from '../lib/api';
import { getStoredTheme, setTheme, type Theme } from '../lib/theme';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StravaConnectButton } from '../components/strava/StravaConnectButton';
import { StravaWordmark } from '../components/strava/StravaWordmark';
import { WhoopPuck } from '../components/whoop/WhoopPuck';
import { usePwaInstall } from '../hooks/usePwaInstall';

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
  const [whoopDebug, setWhoopDebug] = useState<WhoopStrainDebugResponse | null>(null);
  const [authMe, setAuthMe] = useState<AuthMe | null>(null);
  const { canInstall, isInstalled, install } = usePwaInstall();

  const refreshAuth = useCallback(async () => {
    try {
      setAuthMe(await api.getAuthMe());
    } catch {
      setAuthMe(null);
    }
  }, []);

  const refreshWhoopDebug = useCallback(async () => {
    try {
      setWhoopDebug(await api.getWhoopStrainDebug());
    } catch {
      setWhoopDebug(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    const { integrations: list } = await api.getIntegrations();
    setIntegrations(list);
    await refreshWhoopDebug();
  }, [refreshWhoopDebug]);

  useEffect(() => {
    void refreshAuth();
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
  }, [refresh, refreshAuth]);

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
              <Button size="sm" disabled={busy === item.id} onClick={() => sync(item.id as 'whoop' | 'strava')}>
                Sync now
              </Button>
              <Button size="sm" disabled={busy === item.id} onClick={() => disconnect(item.id as 'whoop' | 'strava')}>
                Disconnect
              </Button>
            </>
          )}
        </div>
      );
    }

    if (item.connectType === 'oauth' && item.configured) {
      if (item.id === 'strava') {
        return (
          <StravaConnectButton
            onClick={() => connectOAuth('strava')}
            disabled={busy === 'strava'}
            size="sm"
          />
        );
      }
      return (
        <Button size="sm" variant="primary" onClick={() => connectOAuth(item.id as 'whoop' | 'strava')}>
          Connect
        </Button>
      );
    }

    if (item.connectType === 'mobile') {
      return <span className="integration-status">Connect via iOS app</span>;
    }

    if (item.available) {
      return (
        <Button size="sm" disabled={busy === item.id} onClick={() => demoImport(item.id)}>
          Import demo data
        </Button>
      );
    }

    return <span className="integration-status integration-unavailable">Coming soon</span>;
  };

  return (
    <div className="ui-page ui-page-utility settings-page">
      <PageHeader
        eyebrow="Settings"
        title="Integrations & app"
        subtitle={
          <>
            Connect wearables and apps.{' '}
            <Link to="/profile">Edit profile & goals →</Link>
          </>
        }
      />

      {msg && <Alert tone={msg.includes('failed') || msg.startsWith('Error') ? 'error' : 'success'}>{msg}</Alert>}

      {loading ? (
        <Panel title="Integrations">
          <div className="ui-skeleton" style={{ height: '8rem' }} aria-hidden />
        </Panel>
      ) : (
        <>
          <Panel title={`Connected · ${connected.length}`} accent="recovery">
            {connected.length === 0 ? (
              <div className="integration-empty">
                <p>No integrations connected yet. Link WHOOP or Strava below, or import demo data for other providers.</p>
              </div>
            ) : (
              <div className="integration-grid">
                {connected.map((item) => (
                  <IntegrationCardView key={item.id} item={item} actions={renderActions(item)} />
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Available to connect" accent="strain">
            <div className="integration-grid">
              {available.map((item) => (
                <IntegrationCardView key={item.id} item={item} actions={renderActions(item)} />
              ))}
            </div>
          </Panel>

          {whoopDebug && (
            <Panel title="WHOOP status">
              <p className="settings-card-desc">
                <span className="integration-status integration-connected">App session active</span>
                {' · '}
                User <code>{whoopDebug.userIdShort}…</code>
                {whoopDebug.connected ? (
                  <> · WHOOP connected{whoopDebug.lastSyncAt ? ` · synced ${formatWhen(whoopDebug.lastSyncAt)}` : ''}</>
                ) : (
                  <> · <strong>WHOOP not connected yet</strong></>
                )}
              </p>
              <p className="settings-card-desc">{whoopDebug.hint}</p>
              {!whoopDebug.connected && (
                <>
                  <p className="settings-card-desc">
                    Tap <strong>Connect</strong> on the WHOOP card above, sign in on WHOOP, and approve access.
                  </p>
                  <p className="settings-card-desc">
                    Do not click <strong>Start fresh account</strong> after connecting; it creates a new user without WHOOP.
                  </p>
                </>
              )}
              {whoopDebug.displayStrain != null && (
                <p className="settings-card-desc">
                  Strain for today: <strong>{whoopDebug.displayStrain}</strong>
                </p>
              )}
            </Panel>
          )}
        </>
      )}

      <div className="settings-footer-grid">
        <Panel title="Account">
          {authMe?.emailVerified && authMe.loginEmail ? (
            <p className="settings-card-desc">
              Signed in as <strong>{authMe.loginEmail}</strong>
            </p>
          ) : (
            <p className="settings-card-desc">
              Guest mode. Sign in with email or Google to open this account on another device.
            </p>
          )}
          <p className="settings-card-desc">
            Session ID: <code>{getUserId()?.slice(0, 8) ?? '…'}…</code> (this browser)
          </p>
          <div className="settings-account-actions">
            {!authMe?.emailVerified ? (
              <Button className="ui-btn-block" onClick={() => navigate('/login', { state: { from: '/today' } })}>
                Sign in with email
              </Button>
            ) : null}
            <Button className="ui-btn-block" onClick={() => navigate('/onboarding')}>
              Run setup wizard
            </Button>
            {authMe?.emailVerified ? (
              <Button
                className="ui-btn-block"
                onClick={async () => {
                  await signOut();
                  navigate('/login');
                }}
              >
                Sign out
              </Button>
            ) : null}
            <Button
              className="ui-btn-block"
              onClick={async () => {
                await resetSession();
                await refreshAuth();
                navigate('/onboarding');
              }}
            >
              Start fresh account
            </Button>
          </div>
        </Panel>

        <Panel title="Appearance">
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
        </Panel>

        <Panel title="Install app">
          {isInstalled ? (
            <p className="settings-card-desc">Apex is installed on this device.</p>
          ) : canInstall ? (
            <>
              <p className="settings-card-desc">
                Install Apex for a full-screen home-screen app on Android Chrome.
              </p>
              <Button className="ui-btn-block" onClick={() => void install()}>
                Install Apex
              </Button>
            </>
          ) : (
            <p className="settings-card-desc">
              Open Apex in Chrome on Android, then use the browser menu → <strong>Install app</strong> or{' '}
              <strong>Add to Home screen</strong>.
            </p>
          )}
        </Panel>

        <Panel title="Privacy">
          <Link to="/privacy" className="ui-inline-link">
            Privacy policy →
          </Link>
        </Panel>
      </div>
    </div>
  );
}

function IntegrationCardView({ item, actions }: { item: IntegrationCard; actions: ReactNode }) {
  const initial = item.name.slice(0, 1);
  const whoopWordmark = item.id === 'whoop';
  const stravaWordmark = item.id === 'strava';
  return (
    <article className={`integration-card integration-card-${item.category}${item.connected ? ' integration-card-connected' : ''}`}>
      <div className="integration-card-top">
        <div
          className={`integration-logo integration-logo-${item.id}${stravaWordmark ? ' integration-logo-wordmark' : ''}`}
        >
          {whoopWordmark ? <WhoopPuck size={28} /> : stravaWordmark ? <StravaWordmark height={14} /> : initial}
        </div>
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
