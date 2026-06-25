import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { api, type ProfileSnapshot, type ProfileUpdatePayload, type ProfileTimelineResponse } from '../lib/api';
import { ProfileChatPanel } from '../components/ProfileChatPanel';
import { ProfileTimeline } from '../components/ProfileTimeline';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { HeaderLink, MetaChip, PageHeader } from '../components/ui/PageHeader';
import { Input, TextArea } from '../components/ui/Input';
import { Panel } from '../components/ui/Panel';

const PHASES = [
  { value: 'recomp', label: 'Body recomposition' },
  { value: 'cut', label: 'Cut / fat loss' },
  { value: 'lean_bulk', label: 'Lean bulk' },
  { value: 'maintain', label: 'Maintain' },
];

function phaseLabel(value: string) {
  return PHASES.find((p) => p.value === value)?.label ?? value;
}

function formFingerprint(form: ReturnType<typeof snapshotToForm>): string {
  return JSON.stringify(form);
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
    birthDate: s.user.birthDate?.slice(0, 10) ?? '',
    heightCm: s.user.heightCm != null ? String(s.user.heightCm) : '',
    weightKg: s.body.weightKg != null ? String(s.body.weightKg) : '',
    phaseType: s.goals.phaseType ?? 'recomp',
    targetWeightKg: s.goals.targetWeightKg != null ? String(s.goals.targetWeightKg) : '',
    targetDate: s.goals.targetDate?.slice(0, 10) ?? '',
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
  const [savedFingerprint, setSavedFingerprint] = useState(() => formFingerprint(snapshotToForm(emptySnapshot())));
  const [injuries, setInjuries] = useState<Array<{ body_area: string; status: string; description: string }>>([]);
  const [timeline, setTimeline] = useState<ProfileTimelineResponse | null>(null);
  const [weightLoggedAt, setWeightLoggedAt] = useState<string | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingWeight, setLoggingWeight] = useState(false);
  const [msg, setMsg] = useState('');
  const basicsRef = useRef<HTMLDivElement>(null);
  const goalsRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  const dirty = useMemo(() => formFingerprint(form) !== savedFingerprint, [form, savedFingerprint]);

  const loadProfile = useCallback(async () => {
    const [p, tl] = await Promise.all([api.getProfile(), api.getProfileTimeline()]);
    setTimeline(tl);
    if (p.snapshot) {
      const next = snapshotToForm(p.snapshot);
      setForm(next);
      setSavedFingerprint(formFingerprint(next));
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
      .catch((e) => setMsg(String(e)))
      .finally(() => setLoading(false));
  }, [loadProfile]);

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
    setSaving(true);
    setMsg('');
    try {
      const parsedWeight = form.weightKg ? parseFloat(form.weightKg) : undefined;
      const payload: ProfileUpdatePayload = {
        name: form.name.trim() || undefined,
        sex: form.sex,
        birthDate: form.birthDate || undefined,
        heightCm: form.heightCm ? parseFloat(form.heightCm) : undefined,
        weightKg:
          parsedWeight != null && Number.isFinite(parsedWeight) && parsedWeight > 0
            ? parsedWeight
            : undefined,
        phaseType: form.phaseType,
        targetWeightKg: form.targetWeightKg ? parseFloat(form.targetWeightKg) : undefined,
        targetDate: form.targetDate || null,
        primaryGoalNotes: form.primaryGoalNotes.trim() || undefined,
        strengthGoalNotes: form.strengthGoalNotes.trim() || undefined,
        baseCalories: form.baseCalories ? parseInt(form.baseCalories, 10) : undefined,
        baseProtein: form.baseProtein ? parseInt(form.baseProtein, 10) : undefined,
        sports: form.sports
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await api.updateProfile(payload);
      const next = snapshotToForm(res.snapshot);
      setForm(next);
      setSavedFingerprint(formFingerprint(next));
      setWeightLoggedAt(res.snapshot.body.weightLoggedAt);
      const tl = await api.getProfileTimeline();
      setTimeline(tl);
      setMsg('Profile saved.');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  const logWeightOnly = async () => {
    const w = parseFloat(form.weightKg);
    if (!Number.isFinite(w) || w <= 0) {
      setMsg('Enter a valid weight in kg first.');
      return;
    }
    setLoggingWeight(true);
    setMsg('');
    try {
      await api.logBodyweight(w);
      const [p, tl] = await Promise.all([api.getProfile(), api.getProfileTimeline()]);
      setTimeline(tl);
      if (p.snapshot) {
        const next = snapshotToForm(p.snapshot);
        setForm(next);
        setSavedFingerprint(formFingerprint(next));
        setWeightLoggedAt(p.snapshot.body.weightLoggedAt);
      }
      setMsg('Weight logged.');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setLoggingWeight(false);
    }
  };

  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) {
    return (
      <div className="ui-page profile-page">
        <div className="profile-page-ambient" aria-hidden />
        <PageHeader eyebrow="Profile" title="Loading…" />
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
        title="Your plan & details"
        subtitle="Edit targets and body stats first — progress timeline below."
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

      <nav className="profile-jump" aria-label="Profile sections">
        <button type="button" className="profile-jump-btn" onClick={() => scrollTo(basicsRef)}>
          Basics
        </button>
        <button type="button" className="profile-jump-btn" onClick={() => scrollTo(goalsRef)}>
          Goals
        </button>
        <button type="button" className="profile-jump-btn" onClick={() => scrollTo(progressRef)}>
          Timeline
        </button>
      </nav>

      {msg && <Alert tone={msg.includes('saved') || msg.includes('logged') ? 'success' : 'error'}>{msg}</Alert>}

      <div className="profile-plan-grid">
        <div className="profile-plan-column">
          <div ref={basicsRef} className="profile-panel-row">
            <Panel title="Basics">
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
                <div className="profile-weight-field profile-field-wide">
                  <div className="profile-weight-row">
                    <Input
                      label="Weight (kg)"
                      type="number"
                      step="0.1"
                      value={form.weightKg}
                      onChange={(e) => setField('weightKg', e.target.value)}
                      hint="Logged weigh-ins feed Today and your timeline."
                    />
                    <Button
                      type="button"
                      variant="default"
                      className="profile-weight-log-btn"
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
              </div>
            </Panel>

            <Panel title="Calorie plan" accent="calories">
              <div className="profile-fields profile-fields-2">
                <Input
                  label="Base calories (kcal)"
                  type="number"
                  value={form.baseCalories}
                  onChange={(e) => setField('baseCalories', e.target.value)}
                  hint="Your daily eat target on Today."
                />
                <Input
                  label="Daily protein (g)"
                  type="number"
                  value={form.baseProtein}
                  onChange={(e) => setField('baseProtein', e.target.value)}
                />
              </div>
            </Panel>
          </div>

          <div ref={goalsRef}>
          <Panel title="Goals" accent="coach">
            <div className="profile-fields profile-fields-2">
              <SelectField label="Phase" value={form.phaseType} onChange={(e) => setField('phaseType', e.target.value)}>
                {PHASES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </SelectField>
              <Input
                label="Target weight (kg)"
                type="number"
                step="0.1"
                value={form.targetWeightKg}
                onChange={(e) => setField('targetWeightKg', e.target.value)}
              />
              <div className="profile-field-wide">
                <Input
                  label="Target date"
                  type="date"
                  value={form.targetDate}
                  onChange={(e) => setField('targetDate', e.target.value)}
                  hint="Used on Today to calculate daily deficit and burn target for your goal."
                />
              </div>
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
                />
              </div>
            </div>
          </Panel>
          </div>

          {injuries.length > 0 && (
            <Panel title="Injuries & constraints" accent="recovery">
              <ul className="profile-injury-list">
                {injuries.map((i) => (
                  <li key={i.body_area} className="profile-injury-item">
                    <strong>{i.body_area}</strong> · {i.status}
                    {i.description && <span> — {i.description}</span>}
                  </li>
                ))}
              </ul>
              <p className="profile-injury-hint">Update injuries in the main Coach chat.</p>
            </Panel>
          )}
        </div>

        <aside className="profile-coach-column">
          <ProfileChatPanel onMemoryUpdate={() => void loadProfile()} />
        </aside>
      </div>

      <div ref={progressRef} className="profile-timeline-wrap">
        <div className="profile-timeline-toolbar">
          <h2 className="profile-timeline-title">Progress timeline</h2>
          <button
            type="button"
            className="profile-timeline-toggle"
            onClick={() => setTimelineOpen((o) => !o)}
            aria-expanded={timelineOpen}
          >
            {timelineOpen ? 'Hide' : 'Show'}
          </button>
        </div>
        {timelineOpen && timeline && <ProfileTimeline data={timeline} />}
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
      <select id={id} className="ui-input input" {...props}>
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
