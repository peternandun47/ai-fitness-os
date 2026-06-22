import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ProfileResponse, resetSession, type WhoopConnectionStatus, type StravaConnectionStatus } from '../lib/api';
import { getStoredTheme, setTheme, type Theme } from '../lib/theme';

export default function SettingsPage() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [whoop, setWhoop] = useState<WhoopConnectionStatus | null>(null);
  const [strava, setStrava] = useState<StravaConnectionStatus | null>(null);
  const [baseCalories, setBaseCalories] = useState('');
  const [legBump, setLegBump] = useState('');
  const [protein, setProtein] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.getProfile().then((p) => {
      setProfile(p);
      if (p.profile?.base_calories_kcal != null) setBaseCalories(String(p.profile.base_calories_kcal));
      if (p.profile?.leg_day_calorie_bump != null) setLegBump(String(p.profile.leg_day_calorie_bump));
      if (p.profile?.base_protein_g != null) setProtein(String(p.profile.base_protein_g));
    }).finally(() => setProfileLoading(false));
    api.getWhoopStatus().then(setWhoop).catch(() => setWhoop(null));
    api.getStravaStatus().then(setStrava).catch(() => setStrava(null));

    const params = new URLSearchParams(window.location.search);
    if (params.get('whoop') === 'connected') {
      api.syncWhoop().then(() => api.getWhoopStatus().then(setWhoop));
      setMsg('WHOOP connected successfully.');
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('whoop') === 'error') {
      setMsg(decodeURIComponent(params.get('message') ?? 'WHOOP connection failed'));
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('strava') === 'connected') {
      api.syncStrava().then(() => api.getStravaStatus().then(setStrava));
      setMsg('Strava connected successfully.');
      window.history.replaceState({}, '', '/settings');
    } else if (params.get('strava') === 'error') {
      setMsg(decodeURIComponent(params.get('message') ?? 'Strava connection failed'));
      window.history.replaceState({}, '', '/settings');
    }
  }, []);

  const save = async () => {
    await api.updateTargets({
      baseCalories: parseInt(baseCalories, 10),
      legDayBump: parseInt(legBump, 10),
      baseProtein: parseInt(protein, 10),
    });
    setMsg('Targets saved.');
  };

  const pickTheme = (t: Theme) => {
    setTheme(t);
    setThemeState(t);
  };

  const runSetup = () => navigate('/onboarding');

  const startFresh = async () => {
    await resetSession();
    navigate('/onboarding');
  };

  const connectWhoop = async () => {
    const { url } = await api.getWhoopConnectUrl('/settings');
    window.location.href = url;
  };

  const disconnectWhoop = async () => {
    await api.disconnectWhoop();
    setWhoop(await api.getWhoopStatus());
    setMsg('WHOOP disconnected.');
  };

  const syncWhoop = async () => {
    await api.syncWhoop();
    setWhoop(await api.getWhoopStatus());
    setMsg('WHOOP data synced.');
  };

  const connectStrava = async () => {
    const { url } = await api.getStravaConnectUrl('/settings');
    window.location.href = url;
  };

  const disconnectStrava = async () => {
    await api.disconnectStrava();
    setStrava(await api.getStravaStatus());
    setMsg('Strava disconnected.');
  };

  const syncStrava = async () => {
    await api.syncStrava();
    setStrava(await api.getStravaStatus());
    setMsg('Strava data synced.');
  };

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1 className="page-title">Profile & targets</h1>
        </div>
      </header>

      <div className="card">
        <div className="card-title">WHOOP</div>
        {!whoop?.configured ? (
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            WHOOP OAuth is not configured on the server. Add WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET to backend/.env.
          </p>
        ) : whoop.connected ? (
          <>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              Connected{whoop.lastSyncAt ? ` · last sync ${new Date(whoop.lastSyncAt).toLocaleString()}` : ''}.
              Live refresh on Today (~45s). Server polls every few minutes while API runs.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={syncWhoop}>Sync now</button>
            <button type="button" className="btn btn-outline btn-block" style={{ marginTop: '0.5rem' }} onClick={disconnectWhoop}>
              Disconnect WHOOP
            </button>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              Sign in with WHOOP to import recovery, sleep, strain, and body metrics. OAuth only; we never see your password.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={connectWhoop}>
              Connect WHOOP
            </button>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-title">Strava</div>
        {!strava?.configured ? (
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Strava OAuth is not configured on the server. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to backend/.env.
          </p>
        ) : strava.connected ? (
          <>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              Connected{strava.lastSyncAt ? ` · last sync ${new Date(strava.lastSyncAt).toLocaleString()}` : ''}.
              Activities sync in the background while the API runs.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={syncStrava}>Sync now</button>
            <button type="button" className="btn btn-outline btn-block" style={{ marginTop: '0.5rem' }} onClick={disconnectStrava}>
              Disconnect Strava
            </button>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              Sign in with Strava to import runs, rides, swims, and strength sessions for training load and calorie context.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={connectStrava}>
              Connect Strava
            </button>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-title">Profile setup</div>
        <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
          {profile?.user?.onboarding_completed_at
            ? 'Re-run the setup wizard to connect a wearable or update baseline stats.'
            : 'Finish setup to unlock personalized targets and recovery.'}
        </p>
        <button type="button" className="btn btn-primary btn-block" onClick={runSetup}>
          {profile?.user?.onboarding_completed_at ? 'Run setup wizard' : 'Complete setup'}
        </button>
        <button type="button" className="btn btn-outline btn-block" style={{ marginTop: '0.5rem' }} onClick={startFresh}>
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
        <div className="card-title">Calorie & protein targets</div>
        {profileLoading ? (
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Loading targets…</p>
        ) : (
          <>
            <label className="field-label">Base calories</label>
            <input className="input" type="number" value={baseCalories} onChange={(e) => setBaseCalories(e.target.value)} />
            <label className="field-label">Leg day bump (kcal)</label>
            <input className="input" type="number" value={legBump} onChange={(e) => setLegBump(e.target.value)} />
            <label className="field-label">Daily protein (g)</label>
            <input className="input" type="number" value={protein} onChange={(e) => setProtein(e.target.value)} />
            <button type="button" className="btn btn-primary" onClick={save}>Save</button>
          </>
        )}
        {msg && <div className="alert alert-success" style={{ marginTop: '1rem', marginBottom: 0 }}>{msg}</div>}
      </div>

      <div className="card">
        <div className="card-title">Injuries & constraints</div>
        {profile?.injuries?.length ? (
          profile.injuries.map((i) => (
            <div key={i.body_area} className="rec-item" style={{ marginBottom: '0.5rem' }}>
              <span className="rec-label">{i.body_area}: {i.status}</span>
              <p>{i.description}</p>
            </div>
          ))
        ) : (
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            No injuries on file. Tell the coach in chat to add or update constraints.
          </p>
        )}
      </div>

      <div className="alert alert-warning">
        Not medical advice. Consult a physician or physical therapist for injury treatment.
      </div>
    </>
  );
}
