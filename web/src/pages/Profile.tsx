import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProfileSnapshot, type ProfileUpdatePayload, type ProfileTimelineResponse } from '../lib/api';
import { ProfileChatPanel } from '../components/ProfileChatPanel';
import { ProfileTimeline } from '../components/ProfileTimeline';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';

const PHASES = [
  { value: 'recomp', label: 'Body recomposition' },
  { value: 'cut', label: 'Cut / fat loss' },
  { value: 'lean_bulk', label: 'Lean bulk' },
  { value: 'maintain', label: 'Maintain' },
];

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
      <div className="profile-page">
        <header className="page-header">
          <p className="eyebrow">Profile</p>
          <h1 className="page-title">Loading…</h1>
        </header>
      </div>
    );
  }

  return (
    <div className="ui-page ui-page-utility profile-page">
      <PageHeader
        eyebrow="Profile"
        title="Your plan & details"
        subtitle="Height, weight, goals, and calorie targets drive coaching and Today."
        actions={
          <div className="profile-header-actions">
            <HeaderLink to="/settings">Settings</HeaderLink>
            <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        }
      />

      {msg && (
        <div className={`alert ${msg === 'Profile saved.' ? 'alert-success' : 'alert-error'}`}>{msg}</div>
      )}

      {timeline && <ProfileTimeline data={timeline} />}

      <div className="profile-layout">
        <div className="profile-form-column">
          <section className="card">
            <h2 className="card-title">Basics</h2>
            <div className="profile-fields profile-fields-2">
              <Field label="Name">
                <input className="input" value={form.name} onChange={(e) => setField('name', e.target.value)} />
              </Field>
              <Field label="Sex">
                <select className="input" value={form.sex} onChange={(e) => setField('sex', e.target.value)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Birth date">
                <input className="input" type="date" value={form.birthDate} onChange={(e) => setField('birthDate', e.target.value)} />
              </Field>
              <Field label="Height (cm)">
                <input className="input" type="number" value={form.heightCm} onChange={(e) => setField('heightCm', e.target.value)} />
              </Field>
              <Field label="Weight (kg)">
                <input className="input" type="number" step="0.1" value={form.weightKg} onChange={(e) => setField('weightKg', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card">
            <h2 className="card-title">Goals</h2>
            <div className="profile-fields profile-fields-2">
              <Field label="Phase">
                <select className="input" value={form.phaseType} onChange={(e) => setField('phaseType', e.target.value)}>
                  {PHASES.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Target weight (kg)">
                <input className="input" type="number" step="0.1" value={form.targetWeightKg} onChange={(e) => setField('targetWeightKg', e.target.value)} />
              </Field>
              <Field label="Target date" wide>
                <input
                  className="input"
                  type="date"
                  value={form.targetDate}
                  onChange={(e) => setField('targetDate', e.target.value)}
                />
                <p className="field-hint">Used on Today to calculate daily deficit and burn target for your goal.</p>
              </Field>
              <Field label="Body composition goal" wide>
                <textarea
                  className="textarea"
                  rows={3}
                  value={form.primaryGoalNotes}
                  onChange={(e) => setField('primaryGoalNotes', e.target.value)}
                  placeholder="e.g. Recomp while keeping squat strength"
                />
              </Field>
              <Field label="Strength goals" wide>
                <textarea
                  className="textarea"
                  rows={3}
                  value={form.strengthGoalNotes}
                  onChange={(e) => setField('strengthGoalNotes', e.target.value)}
                  placeholder="e.g. Squat 140kg, bench 100kg, 4× strength per week"
                />
              </Field>
              <Field label="Sports & activities" wide>
                <input
                  className="input"
                  value={form.sports}
                  onChange={(e) => setField('sports', e.target.value)}
                  placeholder="running, strength, pickleball"
                />
              </Field>
            </div>
          </section>

          <section className="card">
            <h2 className="card-title">Calorie plan</h2>
            <div className="profile-fields profile-fields-3">
              <Field label="Base calories (kcal)">
                <input className="input" type="number" value={form.baseCalories} onChange={(e) => setField('baseCalories', e.target.value)} />
              </Field>
              <Field label="Daily protein (g)">
                <input className="input" type="number" value={form.baseProtein} onChange={(e) => setField('baseProtein', e.target.value)} />
              </Field>
              <Field label="Leg day bump (kcal)">
                <input className="input" type="number" value={form.legDayBump} onChange={(e) => setField('legDayBump', e.target.value)} />
              </Field>
            </div>
          </section>

          {injuries.length > 0 && (
            <section className="card">
              <h2 className="card-title">Injuries & constraints</h2>
              <ul className="profile-injury-list">
                {injuries.map((i) => (
                  <li key={i.body_area}>
                    <strong>{i.body_area}</strong> · {i.status}
                    {i.description && <span> — {i.description}</span>}
                  </li>
                ))}
              </ul>
              <p className="profile-injury-hint">Update injuries in the main Coach chat.</p>
            </section>
          )}
        </div>

        <aside className="profile-coach-column">
          <ProfileChatPanel onMemoryUpdate={() => void loadProfile()} />
        </aside>
      </div>
    </div>
  );
}

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`profile-field${wide ? ' profile-field-wide' : ''}`}>
      <label className="field-label">{label}</label>
      {children}
    </div>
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
