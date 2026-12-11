import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  api, ensureAuth,
  type AuthMe, type WearableProvider, type WearableProviderId, type ProfileDraft,
} from '../lib/api';
import { invalidateOnboardingGate } from '../lib/auth-gate';
import { APP_NAME, APP_TAGLINE } from '../lib/brand';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { LoadError } from '../components/ui/LoadError';
import { StravaConnectButton } from '../components/strava/StravaConnectButton';
import { WhoopPuck } from '../components/whoop/WhoopPuck';

const STEPS = 5;

type SetupPath = 'manual' | 'wearable' | null;

function validMeasurement(value: string) {
  return /^\d+(\.\d+)?$/.test(value.trim()) && Number(value) > 0 && Number.isFinite(Number(value));
}

function validBirthDate(value: string) {
  const date = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date < new Date();
}

function applyDraft(draft: ProfileDraft) {
  return {
    name: draft.name ?? '',
    sex: draft.sex,
    birthDate: draft.birthDate,
    height: draft.heightCm != null ? String(draft.heightCm) : '',
    weight: draft.weightKg != null ? String(draft.weightKg) : '',
    phase: draft.phaseType,
    targetWeight: draft.targetWeightKg != null ? String(draft.targetWeightKg) : '',
    baseCalories: draft.baseCalories != null ? String(draft.baseCalories) : '',
    baseProtein: draft.baseProtein != null ? String(draft.baseProtein) : '',
    sports: draft.sports,
    draft,
  };
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const requested = search.get('returnTo') ?? '';
  const returnTo = /^\/(?:today|chat|food|workout|running|progress|profile|settings)(?:[/?#]|$)/.test(requested)
    ? requested : '/today';
  const onboardingReturn = requested && returnTo === requested
    ? `/onboarding?${new URLSearchParams({ returnTo })}` : '/onboarding';
  const [step, setStep] = useState(0);
  const [setupPath, setSetupPath] = useState<SetupPath>(null);
  const [providers, setProviders] = useState<WearableProvider[]>([]);
  const [connecting, setConnecting] = useState<WearableProviderId | null>(null);
  const [wearableConnected, setWearableConnected] = useState(false);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft | null>(null);

  const [name, setName] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | 'other'>('male');
  const [birthDate, setBirthDate] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [phase, setPhase] = useState('recomp');
  const [targetWeight, setTargetWeight] = useState('');
  const [baseCalories, setBaseCalories] = useState('');
  const [baseProtein, setBaseProtein] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [alreadyComplete, setAlreadyComplete] = useState(false);
  const [authMe, setAuthMe] = useState<AuthMe | null>(null);
  const [booting, setBooting] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    ensureAuth().then(async () => {
      const [providersRes, existing, me] = await Promise.all([
        api.getWearableProviders().catch(() => ({ providers: [] })),
        api.getProfile(),
        api.getAuthMe().catch(() => null),
      ]);
      if (!active) return;
      setProviders(providersRes.providers);
      setAlreadyComplete(Boolean(existing.user?.onboarding_completed_at));
      setAuthMe(me);
      const snapshot = existing.snapshot;
      if (snapshot?.user.name) setName(snapshot.user.name);
      const profileSex = snapshot?.user.sex;
      if (profileSex === 'male' || profileSex === 'female' || profileSex === 'other') setSex(profileSex);
      if (snapshot?.user.birthDate) setBirthDate(snapshot.user.birthDate.slice(0, 10));
      if (snapshot?.user.heightCm != null) setHeight(String(snapshot.user.heightCm));
      if (snapshot?.body.weightKg != null) setWeight(String(snapshot.body.weightKg));
      if (snapshot?.goals.phaseType) setPhase(snapshot.goals.phaseType);
      if (snapshot?.goals.targetWeightKg != null) setTargetWeight(String(snapshot.goals.targetWeightKg));
      if (snapshot?.targets.baseCalories != null) setBaseCalories(String(snapshot.targets.baseCalories));
      if (snapshot?.targets.baseProtein != null) setBaseProtein(String(snapshot.targets.baseProtein));
    }).catch((e) => {
      if (active) setLoadError(e instanceof Error ? e.message : 'Could not open setup.');
    }).finally(() => {
      if (active) setBooting(false);
    });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    if (booting || loadError) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('whoop') === 'connected') {
      void handleWhoopReturn();
      window.history.replaceState(window.history.state, '', onboardingReturn);
    } else if (params.get('whoop') === 'error') {
      setError(params.get('message') ?? 'WHOOP connection failed');
      setSetupPath('wearable');
      setStep(2);
      window.history.replaceState(window.history.state, '', onboardingReturn);
    } else if (params.get('strava') === 'connected') {
      void handleStravaReturn();
      window.history.replaceState(window.history.state, '', onboardingReturn);
    } else if (params.get('strava') === 'error') {
      setError(params.get('message') ?? 'Strava connection failed');
      setSetupPath('wearable');
      setStep(2);
      window.history.replaceState(window.history.state, '', onboardingReturn);
    }
  }, [booting, loadError, onboardingReturn]);

  const applyProfileFromDraft = (draft: ProfileDraft) => {
    const applied = applyDraft(draft);
    setProfileDraft(draft);
    if (applied.name) setName(applied.name);
    setSex(applied.sex);
    setBirthDate(applied.birthDate);
    setHeight(applied.height);
    setWeight(applied.weight);
    setPhase(applied.phase);
    setTargetWeight(applied.targetWeight);
    setBaseCalories(applied.baseCalories);
    setBaseProtein(applied.baseProtein);
    setWearableConnected(true);
    setSetupPath('wearable');
    setStep(2);
  };

  const handleWhoopReturn = async () => {
    setConnecting('whoop');
    setError('');
    try {
      await ensureAuth();
      const result = await api.syncWhoop();
      applyProfileFromDraft(result.profileDraft);
    } catch (e) {
      setError(String(e));
    } finally {
      setConnecting(null);
    }
  };

  const handleStravaReturn = async () => {
    setConnecting('strava');
    setError('');
    try {
      await ensureAuth();
      const result = await api.syncStrava();
      applyProfileFromDraft(result.profileDraft);
    } catch (e) {
      setError(String(e));
    } finally {
      setConnecting(null);
    }
  };

  const connectWearable = async (source: WearableProviderId) => {
    setConnecting(source);
    setError('');
    try {
      await ensureAuth();
      if (source === 'whoop') {
        const { url } = await api.getWhoopConnectUrl(onboardingReturn);
        window.location.href = url;
        return;
      }
      if (source === 'strava') {
        const { url } = await api.getStravaConnectUrl(onboardingReturn);
        window.location.href = url;
        return;
      }
      const result = await api.importWearable(source);
      applyProfileFromDraft(result.profileDraft);
    } catch (e) {
      setError(String(e));
    } finally {
      setConnecting(null);
    }
  };

  const validBasics = name.trim().length > 0 && validBirthDate(birthDate) && validMeasurement(weight) && validMeasurement(height);

  const finish = async () => {
    if (saving.current) return;
    if (!validBasics || !validMeasurement(targetWeight)) {
      setError('Check your date of birth, height, and weight entries.');
      return;
    }
    saving.current = true;
    setLoading(true);
    setError('');
    try {
      await ensureAuth();
      const plan = {
        name: name.trim(),
        sex,
        birthDate,
        heightCm: Number(height),
        weightKg: Number(weight),
        phaseType: phase,
        targetWeightKg: Number(targetWeight),
        ...(baseCalories ? { baseCalories: parseInt(baseCalories, 10) } : {}),
        ...(baseProtein ? { baseProtein: parseInt(baseProtein, 10) } : {}),
      };
      if (alreadyComplete) {
        await api.updateProfile(plan);
      } else {
        await api.onboarding({
          ...plan,
          sports: profileDraft?.sports ?? [],
          injuries: [],
          wearableSource: profileDraft?.wearableSummary.source ?? null,
        });
      }
      invalidateOnboardingGate();
      navigate(returnTo, { replace: true });
    } catch (e) {
      setError(String(e));
    } finally {
      saving.current = false;
      setLoading(false);
    }
  };

  const canContinue = () => {
    if (step === 0) return true;
    if (step === 1) return setupPath != null;
    if (step === 2) return (setupPath === 'manual' || wearableConnected) && validBasics;
    if (step === 3) return validMeasurement(targetWeight);
    return true;
  };

  const next = () => {
    if (step === 1 && setupPath === 'manual') {
      setStep(2);
      return;
    }
    if (step === 1 && setupPath === 'wearable') {
      setStep(2);
      return;
    }
    setStep((s) => Math.min(STEPS - 1, s + 1));
  };

  const back = () => {
    if (step === 2 && setupPath === 'wearable' && wearableConnected) {
      setWearableConnected(false);
      setProfileDraft(null);
      return;
    }
    setStep((s) => Math.max(0, s - 1));
  };

  if (booting || loadError) return (
    <div className="onboarding-page">
      <div className="onboarding-card">
        {loadError ? <LoadError title="Could not open setup" message={loadError} onRetry={() => {
          setLoadError('');
          setBooting(true);
          setRetry((count) => count + 1);
        }} /> : <p className="ui-subtitle" role="status">Opening setup…</p>}
      </div>
    </div>
  );

  return (
    <div className="onboarding-page">
      <div className="onboarding-card">
      {alreadyComplete && (
        <button type="button" className="ui-btn" style={{ marginBottom: '1rem', width: '100%' }} onClick={() => navigate(returnTo)}>
          Back to app
        </button>
      )}
      <div className="onboarding-progress" aria-hidden>
        <div className="onboarding-progress-fill" style={{ width: `${((step + 1) / STEPS) * 100}%` }} />
      </div>
      <div className="onboarding-steps" aria-label={`Step ${step + 1} of ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => (
          <div key={i} className={`step-dot${i <= step ? ' done' : ''}`} />
        ))}
      </div>

      {step === 0 && (
        <>
          <p className="eyebrow">Welcome</p>
          <h1 className="ui-title">Welcome to {APP_NAME}</h1>
          {alreadyComplete ? (
            <p className="ui-subtitle">Review your athlete profile and goals.</p>
          ) : authMe?.emailVerified ? (
            <p className="ui-subtitle">
              Signed in as {authMe.loginEmail}. Continue to finish setup, or go back to the app if you are done.
            </p>
          ) : (
            <>
              <p className="ui-subtitle">
                {APP_TAGLINE}. On a new device? Sign in to restore your earlier account. Or set up a new profile here.
              </p>
              <div className="setup-path-grid">
                <button
                  type="button"
                  className="setup-path-card"
                  onClick={() => navigate('/login', { state: { from: returnTo } })}
                >
                  <span className="setup-path-title">Sign in to existing account</span>
                  <span className="setup-path-desc">
                    Google or email magic link. Restores your profile, logs, and wearables on this device.
                  </span>
                  <span className="setup-path-tag">Returning user</span>
                </button>
                <button
                  type="button"
                  className="setup-path-card"
                  onClick={() => setStep(1)}
                >
                  <span className="setup-path-title">Set up a new profile</span>
                  <span className="setup-path-desc">
                    Connect a wearable or enter basics manually. New guest account on this device.
                  </span>
                </button>
              </div>
            </>
          )}
        </>
      )}

      {step === 1 && (
        <>
          <p className="eyebrow">Setup method</p>
          <h1 className="ui-title">How should we build your profile?</h1>
          <div className="setup-path-grid">
            <button
              type="button"
              className={`setup-path-card${setupPath === 'wearable' ? ' selected' : ''}`}
              onClick={() => setSetupPath('wearable')}
            >
              <span className="setup-path-title">Connect wearable</span>
              <span className="setup-path-desc">
                Import weight, sleep, HRV, and activity from WHOOP, Strava, Apple Health, Garmin, or similar.
              </span>
              <span className="setup-path-tag">Recommended</span>
            </button>
            <button
              type="button"
              className={`setup-path-card${setupPath === 'manual' ? ' selected' : ''}`}
              onClick={() => setSetupPath('manual')}
            >
              <span className="setup-path-title">Enter manually</span>
              <span className="setup-path-desc">
                Name, body stats, and goals. No device required.
              </span>
            </button>
          </div>
        </>
      )}

      {step === 2 && setupPath === 'wearable' && !wearableConnected && (
        <>
          <p className="eyebrow">Wearable</p>
          <h1 className="ui-title">Choose your device</h1>
          <p className="ui-subtitle">We pull recent metrics and pre-fill your profile. You can edit before finishing.</p>
          {providers.length === 0 && (
            <LoadError title="Wearable choices are unavailable" onRetry={() => {
              void api.getWearableProviders()
                .then(({ providers: available }) => { setProviders(available); setError(''); })
                .catch(() => setError('Could not load wearable choices. You can also go back and enter your details manually.'));
            }} />
          )}
          <div className="wearable-grid">
            {providers.map((p) =>
              p.id === 'strava' ? (
                <div key={p.id} className="wearable-card wearable-card-strava">
                  <span className="wearable-name">{p.name}</span>
                  <span className="wearable-desc">{p.description}</span>
                  {connecting === p.id ? (
                    <span className="wearable-status">Connecting…</span>
                  ) : (
                    <StravaConnectButton
                      onClick={() => connectWearable('strava')}
                      disabled={!p.available || connecting != null}
                      size="sm"
                    />
                  )}
                </div>
              ) : (
                <button
                  key={p.id}
                  type="button"
                  className={`wearable-card${p.id === 'whoop' ? ' wearable-card-whoop' : ''}`}
                  disabled={!p.available || connecting != null}
                  onClick={() => connectWearable(p.id)}
                >
                  <span className="wearable-name">{p.name}</span>
                  <span className="wearable-desc">{p.description}</span>
                  {connecting === p.id ? (
                    <span className="wearable-status">Connecting…</span>
                  ) : p.id === 'whoop' ? (
                    <>
                      <WhoopPuck size={30} />
                      <span className="wearable-status">Sign in with WHOOP</span>
                    </>
                  ) : (
                    <span className="wearable-status">Connect</span>
                  )}
                </button>
              ),
            )}
          </div>
          {error && <Alert tone="error">{error}</Alert>}
        </>
      )}

      {step === 2 && setupPath === 'wearable' && wearableConnected && profileDraft && (
        <>
          <p className="eyebrow">Review</p>
          <h1 className="ui-title">Profile from {profileDraft.wearableSummary.source}</h1>
          <div className="wearable-summary ui-panel">
            <div className="metric-grid metric-grid-compact">
              {profileDraft.wearableSummary.avgSleepHours != null && (
                <div className="metric-mini">
                  <span className="metric-mini-label">Sleep</span>
                  <span className="metric-mini-value">{profileDraft.wearableSummary.avgSleepHours}h</span>
                </div>
              )}
              {profileDraft.wearableSummary.avgHrvMs != null && (
                <div className="metric-mini">
                  <span className="metric-mini-label">HRV</span>
                  <span className="metric-mini-value">{profileDraft.wearableSummary.avgHrvMs} ms</span>
                </div>
              )}
              {profileDraft.wearableSummary.avgRestingHr != null && (
                <div className="metric-mini">
                  <span className="metric-mini-label">Resting HR</span>
                  <span className="metric-mini-value">{profileDraft.wearableSummary.avgRestingHr} bpm</span>
                </div>
              )}
              {profileDraft.wearableSummary.avgSteps != null && (
                <div className="metric-mini">
                  <span className="metric-mini-label">Steps</span>
                  <span className="metric-mini-value">{profileDraft.wearableSummary.avgSteps.toLocaleString()}</span>
                </div>
              )}
            </div>
            <p className="wearable-inferred">
              {profileDraft.inferred.activityLevel}
              {profileDraft.inferred.baseCalories && baseCalories ? ` · ~${baseCalories} kcal target` : ''}
            </p>
          </div>
          <ProfileFields
            name={name} setName={setName}
            sex={sex} setSex={setSex}
            birthDate={birthDate} setBirthDate={setBirthDate}
            weight={weight} setWeight={setWeight}
            height={height} setHeight={setHeight}
            inferredWeight={profileDraft.inferred.weightKg}
          />
        </>
      )}

      {step === 2 && setupPath === 'manual' && (
        <>
          <p className="eyebrow">Profile</p>
          <h1 className="ui-title">About you</h1>
          <ProfileFields
            name={name} setName={setName}
            sex={sex} setSex={setSex}
            birthDate={birthDate} setBirthDate={setBirthDate}
            weight={weight} setWeight={setWeight}
            height={height} setHeight={setHeight}
          />
        </>
      )}

      {step === 3 && (
        <>
          <p className="eyebrow">Goals</p>
          <h1 className="ui-title">Current phase</h1>
          {['recomp', 'cut', 'lean_bulk', 'maintain'].map((p) => (
            <button key={p} type="button" className={`option-btn${phase === p ? ' selected' : ''}`} onClick={() => setPhase(p)}>
              {p.replace('_', ' ')}
            </button>
          ))}
          <label className="field-label" htmlFor="onboarding-target-weight" style={{ marginTop: '1rem' }}>Target weight (kg)</label>
          <input id="onboarding-target-weight" className="ui-input input" inputMode="decimal" value={targetWeight} onChange={(e) => setTargetWeight(e.target.value)} />
        </>
      )}

      {step === 4 && (
        <>
          <p className="eyebrow">Legal</p>
          <h1 className="ui-title">Disclaimer</h1>
          <p className="ui-subtitle">
            Fitness and nutrition guidance only, not medical advice. See a doctor for pain, injury, or post-surgical rehab.
          </p>
          <p className="ui-subtitle" style={{ marginTop: '0.75rem' }}>
            <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
          </p>
        </>
      )}

      {error && !(step === 2 && setupPath === 'wearable' && !wearableConnected) && <Alert tone="error">{error}</Alert>}

      <div className="row-actions">
        {step > 0 && (
          <Button disabled={loading} onClick={back}>Back</Button>
        )}
        {step === 0 && (alreadyComplete || authMe?.emailVerified) ? (
          <Button variant="primary" onClick={next} disabled={!canContinue()}>
            {alreadyComplete ? 'Review setup' : 'Continue setup'}
          </Button>
        ) : null}
        {step > 0 && step < STEPS - 1 ? (
          <Button variant="primary" onClick={next} disabled={!canContinue()}>
            Continue
          </Button>
        ) : null}
        {step === STEPS - 1 ? (
          <Button variant="primary" onClick={finish} disabled={loading}>
            {loading ? 'Setting up…' : 'Enter'}
          </Button>
        ) : null}
      </div>
      </div>
    </div>
  );
}

function ProfileFields({
  name, setName, sex, setSex, birthDate, setBirthDate,
  weight, setWeight, height, setHeight, inferredWeight,
}: {
  name: string; setName: (v: string) => void;
  sex: 'male' | 'female' | 'other'; setSex: (v: 'male' | 'female' | 'other') => void;
  birthDate: string; setBirthDate: (v: string) => void;
  weight: string; setWeight: (v: string) => void;
  height: string; setHeight: (v: string) => void;
  inferredWeight?: boolean;
}) {
  return (
    <div className="profile-fields">
      <label className="field-label" htmlFor="onboarding-name">Name</label>
      <input id="onboarding-name" className="ui-input input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
      <span className="field-label" id="onboarding-sex-label">Sex</span>
      <div className="ui-segmented" role="group" aria-labelledby="onboarding-sex-label">
        {(['male', 'female', 'other'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={sex === s} className={`segment${sex === s ? ' active' : ''}`} onClick={() => setSex(s)}>
            {s}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor="onboarding-birth-date">Birth date</label>
      <input id="onboarding-birth-date" className="ui-input input" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
      <label className="field-label" htmlFor="onboarding-weight">
        Weight (kg){inferredWeight && <span className="field-hint"> · from wearable</span>}
      </label>
      <input id="onboarding-weight" className="ui-input input" type="number" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} />
      <label className="field-label" htmlFor="onboarding-height">Height (cm)</label>
      <input id="onboarding-height" className="ui-input input" type="number" value={height} onChange={(e) => setHeight(e.target.value)} />
    </div>
  );
}
