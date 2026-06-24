import { useCallback, useEffect, useMemo, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { api, type ProfileSnapshot, type ProfileUpdatePayload, type ProfileTimelineResponse } from '../lib/api';
import { ProfileChatPanel } from '../components/ProfileChatPanel';
import { ProfileTimeline } from '../components/ProfileTimeline';
import { Alert } from '../components/ui/Alert';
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
  const [injuries, setInjuries] = useState<Array<{ body_area: string; status: string; description: string }>>([]);
  const [timeline, setTimeline] = useState<ProfileTimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const loadProfile = useCallback(async () => {
    const [p, tl] = await Promise.all([api.getProfile(), api.getProfileTimeline()]);
    setTimeline(tl);
    if (p.snapshot) {
      setForm(snapshotToForm(p.snapshot));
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
      const payload: ProfileUpdatePayload = {
        name: form.name.trim() || undefined,
        sex: form.sex,
        birthDate: form.birthDate || undefined,
        heightCm: form.heightCm ? parseFloat(form.heightCm) : undefined,
        weightKg: form.weightKg ? parseFloat(form.weightKg) : undefined,
        phaseType: form.phaseType,
        targetWeightKg: form.targetWeightKg ? parseFloat(form.targetWeightKg) : undefined,
        targetDate: form.targetDate || null,
        primaryGoalNotes: form.primaryGoalNotes.trim() || undefined,
        strengthGoalNotes: form.strengthGoalNotes.trim() || undefined,
        baseCalories: form.baseCalories ? parseInt(form.baseCalories, 10) : undefined,
        baseProtein: form.baseProtein ? parseInt(form.baseProtein, 10) : undefined,
        legDayBump: form.legDayBump ? parseInt(form.legDayBump, 10) : undefined,
        sports: form.sports
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await api.updateProfile(payload);
      setForm(snapshotToForm(res.snapshot));
      const tl = await api.getProfileTimeline();
      setTimeline(tl);
      setMsg('Profile saved.');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="ui-page profile-page">
        <div className="profile-page-ambient" aria-hidden />
        <PageHeader eyebrow="Profile" title="Loading…" />
        <div className="ui-skeleton profile-skeleton-timeline" aria-hidden />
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
        subtitle="Height, weight, goals, and calorie targets drive coaching and Today."
        chips={headerChips}
        actions={
          <div className="profile-header-actions">
            <HeaderLink to="/settings">Settings</HeaderLink>
            <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        }
      />

      {msg && <Alert tone={msg === 'Profile saved.' ? 'success' : 'error'}>{msg}</Alert>}

      {timeline && <ProfileTimeline data={timeline} />}

      <div className="profile-plan-grid">
        <div className="profile-plan-column">
          <div className="profile-panel-row">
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
                <Input
                  label="Weight (kg)"
                  type="number"
                  step="0.1"
                  value={form.weightKg}
                  onChange={(e) => setField('weightKg', e.target.value)}
                />
              </div>
            </Panel>

            <Panel title="Calorie plan" accent="calories">
              <div className="profile-fields profile-fields-3">
                <Input
                  label="Base calories (kcal)"
                  type="number"
                  value={form.baseCalories}
                  onChange={(e) => setField('baseCalories', e.target.value)}
                />
                <Input
                  label="Daily protein (g)"
                  type="number"
                  value={form.baseProtein}
                  onChange={(e) => setField('baseProtein', e.target.value)}
                />
                <Input
                  label="Leg day bump (kcal)"
                  type="number"
                  value={form.legDayBump}
                  onChange={(e) => setField('legDayBump', e.target.value)}
                />
              </div>
            </Panel>
          </div>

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
