import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { api, type ProfileSnapshot, type ProfileUpdatePayload } from '../lib/api';
import { ProfileChatPanel } from '../components/ProfileChatPanel';
import { ProfilePhasePicker } from '../components/profile/ProfilePhasePicker';
import { ProfileSection } from '../components/profile/ProfileSection';
import { ProfileSummaryHero } from '../components/profile/ProfileSummaryHero';
import { phaseLabel } from '../components/profile/profile-utils';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { Button } from '../components/ui/Button';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
import { Input, TextArea } from '../components/ui/Input';

/** Profile save dirty state — weight is logged separately, not via Save changes. */
function profileSaveFingerprint(form: ReturnType<typeof snapshotToForm>): string {
  const { weightKg: _w, ...rest } = form;
  return JSON.stringify(rest);
}

type ProfileForm = ReturnType<typeof snapshotToForm>;

function savedFormFromFingerprint(fingerprint: string): ProfileForm | null {
  try {
    return JSON.parse(fingerprint) as ProfileForm;
  } catch {
    return null;
  }
}

function fieldChanged(form: ProfileForm, saved: ProfileForm | null, key: keyof ProfileForm): boolean {
  return saved == null || form[key] !== saved[key];
}

function preserveEdits(next: ProfileForm, draft: ProfileForm, baseline: ProfileForm): ProfileForm {
  const edits = Object.entries(draft).filter(([key, value]) => value !== baseline[key as keyof ProfileForm]);
  return { ...next, ...Object.fromEntries(edits) };
}

function normalizeDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function formatWeightLoggedAt(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function snapshotToForm(s: ProfileSnapshot) {
  return {
    name: s.user.name ?? '',
    sex: (s.user.sex as 'male' | 'female' | 'other') ?? 'male',
    birthDate: normalizeDateInput(s.user.birthDate),
    heightCm: s.user.heightCm != null ? String(s.user.heightCm) : '',
    weightKg: s.body.weightKg != null ? String(s.body.weightKg) : '',
    phaseType: s.goals.phaseType ?? 'recomp',
    targetWeightKg: s.goals.targetWeightKg != null ? String(s.goals.targetWeightKg) : '',
    targetDate: normalizeDateInput(s.goals.targetDate),
    primaryGoalNotes: s.goals.primaryGoalNotes ?? '',
    strengthGoalNotes: s.goals.strengthGoalNotes ?? '',
    baseCalories: s.targets.baseCalories != null ? String(s.targets.baseCalories) : '',
    baseProtein: s.targets.baseProtein != null ? String(s.targets.baseProtein) : '',
    legDayBump: s.targets.legDayBump != null ? String(s.targets.legDayBump) : '',
    sports: s.targets.sports.join(', '),
  };
}

export default function ProfilePage() {
  const [form, setForm] = useState(() => snapshotToForm(emptySnapshot()));
  const [savedFingerprint, setSavedFingerprint] = useState(() => profileSaveFingerprint(snapshotToForm(emptySnapshot())));
  const [injuries, setInjuries] = useState<Array<{ body_area: string; status: string; description: string }>>([]);
  const [weightLoggedAt, setWeightLoggedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loggingWeight, setLoggingWeight] = useState(false);
  const [msg, setMsg] = useState('');
  const basicsRef = useRef<HTMLDivElement>(null);
  const goalsRef = useRef<HTMLDivElement>(null);

  const dirty = useMemo(
    () => profileSaveFingerprint(form) !== savedFingerprint,
    [form, savedFingerprint]
  );

  const loadProfile = useCallback(async (baseline?: ProfileForm | null) => {
    const p = await api.getProfile();
    if (p.snapshot) {
      const next = snapshotToForm(p.snapshot);
      setForm((draft) => baseline ? preserveEdits(next, draft, baseline) : next);
      setSavedFingerprint(profileSaveFingerprint(next));
      setWeightLoggedAt(p.snapshot.body.weightLoggedAt);
      setInjuries(
        p.snapshot.injuries.map((i) => ({
          body_area: i.bodyArea,
          status: i.status,
          description: i.description,
        }))
      );
    } else {
      setInjuries(p.injuries ?? []);
    }
  }, []);

  useEffect(() => {
    loadProfile()
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Could not load your athlete plan.'))
      .finally(() => setLoading(false));
  }, [loadProfile, retry]);

  const setField = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const headerChips = useMemo(() => {
    const chips: ReactNode[] = [<MetaChip key="phase">{phaseLabel(form.phaseType)}</MetaChip>];
    if (form.weightKg) {
      chips.push(<MetaChip key="weight">{form.weightKg} kg</MetaChip>);
    }
    if (form.targetWeightKg) {
      const target = `${form.targetWeightKg} kg target`;
      chips.push(
        <MetaChip key="target">
          {form.targetDate ? `${target} · ${form.targetDate}` : target}
        </MetaChip>
      );
    }
    return chips;
  }, [form.phaseType, form.weightKg, form.targetWeightKg, form.targetDate]);

  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    setMsg('');
    const saved = savedFormFromFingerprint(savedFingerprint);
    const preservedWeight = form.weightKg;
    try {
      const payload: ProfileUpdatePayload = {};
      if (fieldChanged(form, saved, 'name')) payload.name = form.name.trim() || undefined;
      if (fieldChanged(form, saved, 'sex')) payload.sex = form.sex;
      if (fieldChanged(form, saved, 'birthDate')) payload.birthDate = form.birthDate || undefined;
      if (fieldChanged(form, saved, 'heightCm')) {
        payload.heightCm = form.heightCm ? parseFloat(form.heightCm) : undefined;
      }
      if (fieldChanged(form, saved, 'phaseType')) payload.phaseType = form.phaseType;
      if (fieldChanged(form, saved, 'targetWeightKg')) {
        payload.targetWeightKg = form.targetWeightKg ? parseFloat(form.targetWeightKg) : undefined;
      }
      if (fieldChanged(form, saved, 'targetDate')) payload.targetDate = form.targetDate || null;
      if (fieldChanged(form, saved, 'primaryGoalNotes')) {
        payload.primaryGoalNotes = form.primaryGoalNotes.trim() || undefined;
      }
      if (fieldChanged(form, saved, 'strengthGoalNotes')) {
        payload.strengthGoalNotes = form.strengthGoalNotes.trim() || undefined;
      }
      if (fieldChanged(form, saved, 'baseCalories')) {
        payload.baseCalories = form.baseCalories ? parseInt(form.baseCalories, 10) : undefined;
      }
      if (fieldChanged(form, saved, 'baseProtein')) {
        payload.baseProtein = form.baseProtein ? parseInt(form.baseProtein, 10) : undefined;
      }
      if (fieldChanged(form, saved, 'sports')) {
        payload.sports = form.sports
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const res = await api.updateProfile(payload);
      const next = snapshotToForm(res.snapshot);
      next.weightKg = preservedWeight;
      if (payload.birthDate === undefined) next.birthDate = form.birthDate;
      if (payload.targetDate === undefined) next.targetDate = form.targetDate;
      setForm((draft) => preserveEdits(next, draft, form));
      setSavedFingerprint(profileSaveFingerprint(next));
      setMsg('Profile saved.');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  const logWeightOnly = async () => {
    if (loggingWeight) return;
    const w = Number(form.weightKg);
    if (!Number.isFinite(w) || w <= 0) {
      setMsg('Enter a valid weight in kg first.');
      return;
    }
    setLoggingWeight(true);
    setMsg('');
    try {
      await api.logBodyweight(w);
      setMsg('Weight logged.');
      await api.getProfile().then((p) => {
        if (p.snapshot) setWeightLoggedAt(p.snapshot.body.weightLoggedAt);
      }).catch(() => {
        setMsg('Weight logged. The last weigh-in date could not refresh.');
      });
    } catch (e) {
      setMsg(String(e));
    } finally {
      setLoggingWeight(false);
    }
  };

  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loadError) return <LoadError title="Could not load Profile" message={loadError} onRetry={() => {
    setLoadError('');
    setLoading(true);
    setRetry((n) => n + 1);
  }} />;

  if (loading) {
    return (
      <div className="ui-page profile-page">
        <div className="profile-page-ambient" aria-hidden />
        <PageHeader eyebrow="Profile" title="Loading…" />
        <div className="profile-hero-grid profile-hero-grid-loading" aria-hidden>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="ui-skeleton profile-stat-card" />
          ))}
        </div>
        <div className="profile-plan-grid">
          <div className="profile-plan-column">
            <div className="profile-panel-row">
              <div className="ui-skeleton" style={{ height: '14rem' }} aria-hidden />
              <div className="ui-skeleton" style={{ height: '14rem' }} aria-hidden />
            </div>
            <div className="ui-skeleton" style={{ height: '12rem' }} aria-hidden />
          </div>
          <div className="ui-skeleton profile-skeleton-coach" aria-hidden />
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page profile-page">
      <div className="profile-page-ambient" aria-hidden />
      <PageHeader
        eyebrow="Profile"
        title="Your athlete plan"
        subtitle="Targets, body stats, and goals that power Today and Coach."
        chips={headerChips}
        actions={
          <div className="profile-header-actions">
            <HeaderLink to="/settings">Settings</HeaderLink>
            <HeaderLink to="/progress">Progress</HeaderLink>
            <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving || !dirty}>
              {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
            </button>
          </div>
        }
      />

      <ProfileSummaryHero
        phaseType={form.phaseType}
        weightKg={form.weightKg}
        targetWeightKg={form.targetWeightKg}
        targetDate={form.targetDate}
        baseCalories={form.baseCalories}
        baseProtein={form.baseProtein}
        weightLoggedAt={weightLoggedAt}
      />

      <nav className="profile-jump" aria-label="Profile sections">
        <button type="button" className="profile-jump-btn" onClick={() => scrollTo(basicsRef)}>
          Basics
        </button>
        <button type="button" className="profile-jump-btn" onClick={() => scrollTo(goalsRef)}>
          Goals
        </button>
      </nav>

      {msg && <Alert tone={msg.includes('saved') || msg.includes('logged') ? 'success' : 'error'}>{msg}</Alert>}

      <div className="profile-plan-grid">
        <div className="profile-plan-column">
          <div ref={basicsRef} className="profile-panel-row">
            <ProfileSection
              title="About you"
              description="Identity and body measurements used for targets and coaching context."
              className="profile-section-panel"
            >
              <div className="profile-fields profile-fields-2">
                <Input label="Name" value={form.name} onChange={(e) => setField('name', e.target.value)} />
                <SelectField label="Sex" value={form.sex} onChange={(e) => setField('sex', e.target.value)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </SelectField>
                <Input
                  label="Birth date"
                  type="date"
                  value={form.birthDate}
                  onChange={(e) => setField('birthDate', e.target.value)}
                />
                <Input
                  label="Height (cm)"
                  type="number"
                  value={form.heightCm}
                  onChange={(e) => setField('heightCm', e.target.value)}
                />
              </div>
              <div className="profile-weight-card">
                <div className="profile-weight-card-copy">
                  <span className="profile-weight-card-label">Current weight</span>
                  <p className="profile-weight-card-hint">
                    Log weigh-ins here. Charts and history live on Progress.
                  </p>
                </div>
                <div className="profile-weight-row">
                  <Input
                    label="Weight (kg)"
                    type="number"
                    step="0.1"
                    value={form.weightKg}
                    onChange={(e) => setField('weightKg', e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="default"
                    className="profile-weight-log-btn ui-btn-primary"
                    onClick={logWeightOnly}
                    disabled={loggingWeight}
                  >
                    {loggingWeight ? 'Logging…' : 'Log weight'}
                  </Button>
                </div>
                {formatWeightLoggedAt(weightLoggedAt) && (
                  <p className="profile-weight-logged">Last logged {formatWeightLoggedAt(weightLoggedAt)}</p>
                )}
              </div>
            </ProfileSection>

            <ProfileSection
              title="Nutrition targets"
              description="Daily eat targets shown on Today and used for deficit pacing."
              accent="calories"
              className="profile-section-panel"
            >
              <div className="profile-macro-grid">
                <div className="profile-macro-field">
                  <Input
                    label="Base calories (kcal)"
                    type="number"
                    value={form.baseCalories}
                    onChange={(e) => setField('baseCalories', e.target.value)}
                  />
                </div>
                <div className="profile-macro-field profile-macro-field-protein">
                  <Input
                    label="Daily protein (g)"
                    type="number"
                    value={form.baseProtein}
                    onChange={(e) => setField('baseProtein', e.target.value)}
                  />
                </div>
              </div>
            </ProfileSection>
          </div>

          <div ref={goalsRef}>
            <ProfileSection
              title="Goals & phase"
              description="Phase sets coach tone. Target weight and date drive burn targets on Today."
              accent="coach"
              className="profile-section-panel profile-section-goals"
            >
              <ProfilePhasePicker value={form.phaseType} onChange={(v) => setField('phaseType', v)} />
              <div className="profile-fields profile-fields-2 profile-fields-spaced">
                <Input
                  label="Target weight (kg)"
                  type="number"
                  step="0.1"
                  value={form.targetWeightKg}
                  onChange={(e) => setField('targetWeightKg', e.target.value)}
                />
                <Input
                  label="Target date"
                  type="date"
                  value={form.targetDate}
                  onChange={(e) => setField('targetDate', e.target.value)}
                />
                <div className="profile-field-wide">
                  <TextArea
                    label="Body composition goal"
                    rows={3}
                    value={form.primaryGoalNotes}
                    onChange={(e) => setField('primaryGoalNotes', e.target.value)}
                    placeholder="e.g. Recomp while keeping squat strength"
                  />
                </div>
                <div className="profile-field-wide">
                  <TextArea
                    label="Strength goals"
                    rows={3}
                    value={form.strengthGoalNotes}
                    onChange={(e) => setField('strengthGoalNotes', e.target.value)}
                    placeholder="e.g. Squat 140kg, bench 100kg, 4× strength per week"
                  />
                </div>
                <div className="profile-field-wide">
                  <Input
                    label="Sports & activities"
                    value={form.sports}
                    onChange={(e) => setField('sports', e.target.value)}
                    placeholder="running, strength, pickleball"
                    hint="Comma-separated. Helps coach tailor training and recovery advice."
                  />
                </div>
              </div>
            </ProfileSection>
          </div>

          {injuries.length > 0 && (
            <ProfileSection
              title="Injuries & constraints"
              description="Logged from Coach. Mention new issues in chat to keep these updated."
              accent="recovery"
              className="profile-section-panel"
            >
              <ul className="profile-injury-list">
                {injuries.map((i) => (
                  <li key={i.body_area} className="profile-injury-item">
                    <span className="profile-injury-badge">{i.body_area}</span>
                    <span className="profile-injury-status">{i.status}</span>
                    {i.description && <span className="profile-injury-desc">{i.description}</span>}
                  </li>
                ))}
              </ul>
            </ProfileSection>
          )}
        </div>

        <aside className="profile-coach-column">
          <ProfileChatPanel onMemoryUpdate={() => void loadProfile(savedFormFromFingerprint(savedFingerprint))
            .catch(() => setMsg('Could not refresh your profile after the Coach update.'))} />
        </aside>
      </div>

      {dirty && (
        <div className="profile-save-bar" role="status">
          <span>Unsaved changes</span>
          <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  );
}

function SelectField({
  label,
  hint,
  wide,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const id = label.toLowerCase().replace(/\s+/g, '-');
  return (
    <label className={`ui-field${wide ? ' profile-field-wide' : ''}`} htmlFor={id}>
      <span className="ui-field-label">{label}</span>
      <select id={id} className="ui-input input profile-select" {...props}>
        {children}
      </select>
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

function emptySnapshot(): ProfileSnapshot {
  return {
    user: { name: null, sex: null, birthDate: null, heightCm: null, onboardingCompletedAt: null },
    body: { weightKg: null, weightLoggedAt: null },
    targets: { baseCalories: null, baseProtein: null, legDayBump: null, sports: [] },
    goals: { phaseType: 'recomp', targetWeightKg: null, targetDate: null, primaryGoalNotes: null, strengthGoalNotes: null },
    injuries: [],
  };
}
