import { useCallback, useEffect, useRef, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { api, type ProfileSnapshot, type ProfileUpdatePayload } from '../lib/api';
import { ProfileChatPanel } from '../components/ProfileChatPanel';
import { ProfilePhasePicker } from '../components/profile/ProfilePhasePicker';
import { ProfileSection } from '../components/profile/ProfileSection';
import { ProfileSummaryHero } from '../components/profile/ProfileSummaryHero';
import { Alert } from '../components/ui/Alert';
import { LoadError } from '../components/ui/LoadError';
import { Button } from '../components/ui/Button';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { Input, TextArea } from '../components/ui/Input';

type ProfileForm = ReturnType<typeof snapshotToForm>;
type Notice = { text: string; tone: 'success' | 'error' };

function preserveEdits(next: ProfileForm, draft: ProfileForm, baseline: ProfileForm): ProfileForm {
  const edits = Object.entries(draft).filter(([key, value]) => value !== baseline[key as keyof ProfileForm]);
  return { ...next, ...Object.fromEntries(edits) };
}

function normalizeDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function snapshotToForm(s: ProfileSnapshot) {
  return {
    name: s.user.name ?? '',
    sex: (s.user.sex as 'male' | 'female' | 'other') ?? 'male',
    birthDate: normalizeDateInput(s.user.birthDate),
    heightCm: s.user.heightCm != null ? String(s.user.heightCm) : '',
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
  const [saved, setSaved] = useState(form);
  const [weightDraft, setWeightDraft] = useState('');
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [injuries, setInjuries] = useState<Array<{ body_area: string; status: string; description: string }>>([]);
  const [weightLoggedAt, setWeightLoggedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loggingWeight, setLoggingWeight] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [weightNotice, setWeightNotice] = useState<Notice | null>(null);
  const savingPlan = useRef(false);
  const savingWeight = useRef(false);
  const profileRevision = useRef(0);
  const weightRevision = useRef(0);

  const dirty = Object.keys(form).some((key) => form[key as keyof ProfileForm] !== saved[key as keyof ProfileForm]);

  const loadProfile = useCallback(async (baseline?: ProfileForm | null) => {
    const revision = ++profileRevision.current;
    const weighInRevision = weightRevision.current;
    const p = await api.getProfile();
    if (revision !== profileRevision.current) return;
    if (p.snapshot) {
      const next = snapshotToForm(p.snapshot);
      setForm((draft) => baseline ? preserveEdits(next, draft, baseline) : next);
      setSaved(next);
      if (!savingWeight.current && weighInRevision === weightRevision.current) {
        setWeightKg(p.snapshot.body.weightKg);
        setWeightLoggedAt(p.snapshot.body.weightLoggedAt);
      }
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

  useEffect(() => {
    if (notice?.tone !== 'success') return;
    const timeout = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const setField = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setNotice(null);
  };

  const save = async () => {
    if (savingPlan.current || !dirty) return;
    const changed = (key: keyof ProfileForm) => form[key] !== saved[key];
    const numericFields = [
      ['heightCm', 'Height', false, false], ['targetWeightKg', 'Target weight', false, false],
      ['baseCalories', 'Base calories', true, false], ['baseProtein', 'Daily protein', true, false],
      ['legDayBump', 'Leg-day addition', true, true],
    ] as const;
    const payload: ProfileUpdatePayload = {};
    for (const [key, label, wholeNumber, allowZero] of numericFields) {
      if (!changed(key)) continue;
      const value = Number(form[key]);
      if (!form[key].trim() || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0)
        || (wholeNumber && !Number.isSafeInteger(value))) {
        const expected = wholeNumber ? 'a whole number' : 'a number';
        setNotice({ text: `${label} must be ${expected} ${allowZero ? 'of zero or more' : 'greater than zero'}.`, tone: 'error' });
        document.getElementById(`profile-${key}`)?.focus();
        return;
      }
      payload[key] = value;
    }
    savingPlan.current = true;
    setSaving(true);
    setNotice(null);
    try {
      if (changed('name')) payload.name = form.name.trim();
      if (changed('sex')) payload.sex = form.sex;
      if (changed('birthDate') && !form.birthDate) {
        setNotice({ text: 'Enter a birth date.', tone: 'error' });
        document.getElementById('profile-birthDate')?.focus();
        return;
      }
      if (changed('birthDate')) payload.birthDate = form.birthDate;
      if (changed('phaseType')) payload.phaseType = form.phaseType;
      if (changed('targetDate')) payload.targetDate = form.targetDate || null;
      if (changed('primaryGoalNotes')) payload.primaryGoalNotes = form.primaryGoalNotes.trim();
      if (changed('strengthGoalNotes')) payload.strengthGoalNotes = form.strengthGoalNotes.trim();
      if (changed('sports')) {
        payload.sports = form.sports
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const res = await api.updateProfile(payload);
      profileRevision.current++;
      const next = snapshotToForm(res.snapshot);
      setForm((draft) => preserveEdits(next, draft, form));
      setSaved(next);
      setNotice({ text: 'Plan saved.', tone: 'success' });
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : 'Could not save your plan.', tone: 'error' });
    } finally {
      savingPlan.current = false;
      setSaving(false);
    }
  };

  const logWeightOnly = async () => {
    if (savingWeight.current) return;
    const w = Number(weightDraft);
    if (!Number.isFinite(w) || w <= 0) {
      setWeightNotice({ text: 'Enter a valid weight in kg.', tone: 'error' });
      return;
    }
    savingWeight.current = true;
    setLoggingWeight(true);
    setWeightNotice(null);
    try {
      await api.logBodyweight(w);
      weightRevision.current++;
      setWeightKg(w);
      setWeightDraft('');
      setWeightNotice({ text: 'Weight logged.', tone: 'success' });
      await api.getProfile().then((p) => {
        if (p.snapshot) {
          setWeightKg(p.snapshot.body.weightKg);
          setWeightLoggedAt(p.snapshot.body.weightLoggedAt);
        }
      }).catch(() => {
        setWeightLoggedAt(null);
        setWeightNotice({ text: 'Weight logged. The weigh-in date is temporarily unavailable.', tone: 'success' });
      });
    } catch (e) {
      setWeightNotice({ text: e instanceof Error ? e.message : 'Could not log your weight.', tone: 'error' });
    } finally {
      savingWeight.current = false;
      setLoggingWeight(false);
    }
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
          {Array.from({ length: 4 }).map((_, i) => (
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
        title={saved.name ? `${saved.name.trim().split(/\s+/)[0]}’s plan` : 'Your athlete plan'}
        actions={
          <div className="profile-header-actions">
            <HeaderLink to="/progress">View progress ↗</HeaderLink>
          </div>
        }
      />

      <ProfileSummaryHero
        phaseType={saved.phaseType}
        weightKg={weightKg}
        targetWeightKg={saved.targetWeightKg}
        targetDate={saved.targetDate}
        baseCalories={saved.baseCalories}
        baseProtein={saved.baseProtein}
        weightLoggedAt={weightLoggedAt}
      />

      <nav className="profile-jump" aria-label="Profile sections">
        <a className="profile-jump-btn" href="#weigh-in">Weigh-in</a>
        <a className="profile-jump-btn" href="#profile-basics">About you</a>
        <a className="profile-jump-btn" href="#profile-nutrition">Nutrition</a>
        <a className="profile-jump-btn" href="#profile-goals">Goals</a>
        <a className="profile-jump-btn" href="#profile-coach">Coach</a>
      </nav>

      <div className="profile-plan-grid">
        <div className="profile-plan-column">
          <div className="profile-panel-row profile-basics-grid">
            <ProfileSection id="weigh-in" title="Log a weigh-in" className="profile-section-panel profile-weigh-in">
              <form className="profile-weight-row" onSubmit={(event) => { event.preventDefault(); void logWeightOnly(); }}>
                <Input label="Weight (kg)" type="number" min="0.1" step="0.1" inputMode="decimal"
                  placeholder={weightKg == null ? undefined : String(weightKg)}
                  value={weightDraft} disabled={loggingWeight} onChange={(e) => setWeightDraft(e.target.value)} />
                <Button type="submit" variant="primary" className="profile-weight-log-btn" disabled={loggingWeight || !weightDraft.trim()}>
                  {loggingWeight ? 'Logging…' : 'Log weight'}
                </Button>
              </form>
              {weightNotice && <Alert tone={weightNotice.tone}>{weightNotice.text}</Alert>}
            </ProfileSection>
            <ProfileSection
              id="profile-basics"
              title="About you"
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
                  id="profile-birthDate"
                  type="date"
                  value={form.birthDate}
                  onChange={(e) => setField('birthDate', e.target.value)}
                />
                <Input
                  label="Height (cm)"
                  id="profile-heightCm"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={form.heightCm}
                  onChange={(e) => setField('heightCm', e.target.value)}
                />
              </div>
            </ProfileSection>
          </div>

          <ProfileSection
            id="profile-nutrition"
            title="Nutrition targets"
            description="Set the calorie and protein targets used on Today."
            accent="calories"
            className="profile-section-panel"
          >
            <div className="profile-macro-grid">
              <div className="profile-macro-field">
                <Input
                  label="Base calories (kcal)"
                  id="profile-baseCalories"
                  type="number"
                  value={form.baseCalories}
                  onChange={(e) => setField('baseCalories', e.target.value)}
                />
              </div>
              <div className="profile-macro-field profile-macro-field-protein">
                <Input
                  label="Daily protein (g)"
                  id="profile-baseProtein"
                  type="number"
                  value={form.baseProtein}
                  onChange={(e) => setField('baseProtein', e.target.value)}
                />
              </div>
              <Input label="Leg-day addition (kcal)" id="profile-legDayBump" type="number" min="0"
                value={form.legDayBump} onChange={(e) => setField('legDayBump', e.target.value)} />
            </div>
          </ProfileSection>

          <ProfileSection
            id="profile-goals"
            title="Goals & phase"
            description="Choose a phase and set the goal you’re working toward."
            accent="coach"
            className="profile-section-panel profile-section-goals"
          >
            <ProfilePhasePicker value={form.phaseType} onChange={(v) => setField('phaseType', v)} />
            <div className="profile-fields profile-fields-2 profile-fields-spaced">
              <Input
                label="Target weight (kg)"
                id="profile-targetWeightKg"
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

        <aside id="profile-coach" className="profile-coach-column">
          <ProfileChatPanel onMemoryUpdate={() => void loadProfile(saved)
            .catch(() => setNotice({ text: 'Could not refresh your profile after the Coach update.', tone: 'error' }))} />
        </aside>
      </div>

      {(dirty || notice) && (
        <div className="profile-save-bar">
          <span role={notice?.tone === 'error' ? 'alert' : 'status'}>
            {notice?.tone === 'error' ? notice.text : dirty ? 'Unsaved plan changes' : notice?.text}
          </span>
          {dirty && (
            <div className="profile-save-actions">
              <button type="button" className="ui-btn" onClick={() => { setForm(saved); setNotice(null); }} disabled={saving}>Discard edits</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          )}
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
