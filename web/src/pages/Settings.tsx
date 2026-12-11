import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { LoadError } from '../components/ui/LoadError';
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
  const [params, setParams] = useSearchParams();
  const [integrations, setIntegrations] = useState<IntegrationCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const actionInFlight = useRef(false);
  const refreshRevision = useRef(0);
  const processedCallback = useRef('');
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

  const refresh = useCallback(async () => {
    const revision = ++refreshRevision.current;
    setLoadError('');
    try {
      const { integrations: list } = await api.getIntegrations();
      if (revision !== refreshRevision.current) return;
      setIntegrations(list);
      void api.getWhoopStrainDebug().catch(() => null).then((status) => {
        if (revision === refreshRevision.current) setWhoopDebug(status);
      });
    } catch (error) {
      if (revision === refreshRevision.current) {
        setLoadError(error instanceof Error ? error.message : 'Could not refresh integrations.');
      }
    } finally {
      if (revision === refreshRevision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
    void refresh();
  }, [refresh, refreshAuth]);

  const runAction = useCallback(async (id: string, operation: () => Promise<string | void>, failure: string) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(id);
    setNotice(null);
    try {
      const message = await operation();
      if (message) setNotice({ text: message, tone: 'success' });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setNotice({ text: detail ? `${failure} ${detail}` : failure, tone: 'error' });
    } finally {
      actionInFlight.current = false;
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    const provider = params.has('whoop') ? 'whoop' : params.has('strava') ? 'strava' : null;
    const callback = params.toString();
    if (!provider || processedCallback.current === callback) return;
    const status = params.get(provider);
    if (status !== 'connected' && status !== 'error') return;
    processedCallback.current = callback;
    const next = new URLSearchParams(params);
    next.delete(provider);
    next.delete('message');
    setParams(next, { replace: true });
    const name = provider === 'whoop' ? 'WHOOP' : 'Strava';
    if (status === 'error') {
      setNotice({ text: params.get('message') || `${name} connection failed.`, tone: 'error' });
      return;
    }
    setNotice({ text: `${name} connected.`, tone: 'success' });
  }, [params, setParams]);

  const connected = integrations.filter((i) => i.connected);
  const available = integrations.filter((i) => !i.connected);

  const pickTheme = (t: Theme) => {
    setTheme(t);
    setThemeState(t);
  };

  const connectOAuth = (id: 'whoop' | 'strava') => runAction(id, async () => {
    const { url } =
      id === 'whoop'
        ? await api.getWhoopConnectUrl('/settings')
        : await api.getStravaConnectUrl('/settings');
    window.location.href = url;
  }, `Could not connect ${id === 'whoop' ? 'WHOOP' : 'Strava'}.`);

  const disconnect = (id: 'whoop' | 'strava') => runAction(id, async () => {
    if (id === 'whoop') await api.disconnectWhoop();
    else await api.disconnectStrava();
    await refresh();
    return `${id === 'whoop' ? 'WHOOP' : 'Strava'} disconnected.`;
  }, 'Could not disconnect.');

  const sync = (id: 'whoop' | 'strava') => runAction(id, async () => {
    if (id === 'whoop') await api.syncWhoop();
    else await api.syncStrava();
    await refresh();
    return `${id === 'whoop' ? 'WHOOP' : 'Strava'} synced.`;
  }, 'Could not sync.');

  const demoImport = (id: WearableProviderId) => runAction(id, async () => {
    await api.importWearable(id);
    await refresh();
    return 'Demo data imported.';
  }, 'Could not import demo data.');

  const renderActions = (item: IntegrationCard) => {
    if (!item.configured && item.connectType === 'oauth') {
      return <span className="integration-status integration-unavailable">Not configured on server</span>;
    }

    if (item.connected) {
      return (
        <div className="integration-actions">
          {(item.id === 'whoop' || item.id === 'strava') && (
            <>
              <Button size="sm" disabled={busy != null} onClick={() => sync(item.id as 'whoop' | 'strava')}>
                {busy === item.id ? 'Working…' : 'Sync now'}
              </Button>
              <Button size="sm" disabled={busy != null} onClick={() => disconnect(item.id as 'whoop' | 'strava')}>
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
            disabled={busy != null}
            size="sm"
          />
        );
      }
      return (
        <Button size="sm" variant="primary" disabled={busy != null} onClick={() => connectOAuth(item.id as 'whoop' | 'strava')}>
          {busy === item.id ? 'Connecting…' : 'Connect'}
        </Button>
      );
    }

    if (item.connectType === 'mobile') {
      return <span className="integration-status integration-unavailable">HealthKit setup unavailable</span>;
    }

    if (item.available) {
      return (
        <Button size="sm" disabled={busy != null} onClick={() => demoImport(item.id)}>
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
        title="Connections and preferences"
        subtitle={
          <>
            Connect wearables and apps.{' '}
            <Link to="/profile">Edit profile & goals →</Link>
          </>
        }
      />

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {loadError && <LoadError title="Could not refresh integrations" message={loadError} onRetry={refresh} />}

      {loading ? (
        <Panel title="Integrations">
          <div className="ui-skeleton" style={{ height: '8rem' }} aria-hidden />
        </Panel>
      ) : (!loadError || integrations.length > 0) && (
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

          <Panel title="More sources" accent="strain">
            <div className="integration-grid">
              {available.map((item) => (
                <IntegrationCardView key={item.id} item={item} actions={renderActions(item)} />
              ))}
            </div>
          </Panel>

          {whoopDebug && (
            <details className="settings-diagnostics ui-panel">
              <summary>WHOOP diagnostics</summary>
              <div className="ui-panel-body">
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
                  <p className="settings-card-desc">
                    Tap <strong>Connect</strong> on the WHOOP card above, sign in on WHOOP, and approve access.
                  </p>
                )}
                {whoopDebug.displayStrain != null && (
                  <p className="settings-card-desc">
                    Strain for today: <strong>{whoopDebug.displayStrain}</strong>
                  </p>
                )}
              </div>
            </details>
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
            <Button className="ui-btn-block" onClick={() => navigate('/onboarding?returnTo=%2Fsettings')}>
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
              disabled={busy != null}
              onClick={() => runAction('account', async () => {
                await resetSession();
                await refreshAuth();
                navigate('/onboarding');
              }, 'Could not start a fresh account.')}
            >
              Start a new guest account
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
                aria-pressed={theme === t}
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
              <Button className="ui-btn-block" disabled={busy != null} onClick={() => runAction('install', async () => {
                await install();
              }, 'Could not open the install prompt.')}>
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
