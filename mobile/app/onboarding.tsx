import { useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Action, Card, Chip, Field, Heading, LoadState, Notice, Screen, TextRow, ui } from '../components/Screen';
import { api, ensureGuestSession, type AthletePlan } from '../lib/api';
import { getErrorMessage, useFocusedData } from '../lib/useFocusedData';

const PHASES = [
  ['recomp', 'Recomposition'], ['cut', 'Fat loss'], ['lean_bulk', 'Lean bulk'], ['maintain', 'Maintain'],
] as const;
const SEXES = [['male', 'Male'], ['female', 'Female'], ['other', 'Other']] as const;
const TITLES = ['About you', 'Choose a goal', 'Review your plan'];
const displayNumber = (value: number | null | undefined) => value == null ? '' : String(value);
const parseNumber = (value: string) => Number(value.trim().replace(',', '.'));

async function loadProfile() {
  await ensureGuestSession();
  return api.getProfile();
}

function validBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date < new Date();
}

function validMeasurement(value: string) {
  const amount = parseNumber(value);
  return Number.isFinite(amount) && amount > 0;
}

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { data, error, reload } = useFocusedData(loadProfile, 'Could not load your profile.');
  return (
    <Screen contentContainerStyle={{ paddingTop: insets.top + 16 }}>
      {data ? <PlanForm snapshot={data.snapshot} editing={Boolean(data.user?.onboarding_completed_at)} /> : (
        <>
          <Heading title="Set up Apex" />
          <LoadState label={error ? 'Could not open setup' : 'Opening setup…'} error={error} onRetry={reload} />
        </>
      )}
    </Screen>
  );
}

type Snapshot = Awaited<ReturnType<typeof api.getProfile>>['snapshot'];

function PlanForm({ snapshot, editing }: { snapshot: Snapshot; editing: boolean }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(snapshot?.user.name ?? '');
  const [sex, setSex] = useState<AthletePlan['sex'] | ''>(
    SEXES.find(([key]) => key === snapshot?.user.sex)?.[0] ?? ''
  );
  const [birthDate, setBirthDate] = useState(snapshot?.user.birthDate?.slice(0, 10) ?? '');
  const [weight, setWeight] = useState(displayNumber(snapshot?.body.weightKg));
  const [height, setHeight] = useState(displayNumber(snapshot?.user.heightCm));
  const [phase, setPhase] = useState(snapshot?.goals.phaseType || 'recomp');
  const [target, setTarget] = useState(displayNumber(snapshot?.goals.targetWeightKg));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const writing = useRef(false);

  const validBasics = Boolean(name.trim() && sex && validBirthDate(birthDate.trim())
    && validMeasurement(height) && validMeasurement(weight));
  const validGoal = validMeasurement(target);
  const lastStep = TITLES.length - 1;

  const finish = async () => {
    if (writing.current || !validBasics || !validGoal || !sex) return;
    writing.current = true;
    setSaving(true);
    setError('');
    const plan: AthletePlan = {
      name: name.trim(),
      sex,
      birthDate: birthDate.trim(),
      heightCm: parseNumber(height),
      phaseType: phase,
      targetWeightKg: parseNumber(target),
      weightKg: parseNumber(weight),
    };
    try {
      if (editing) await api.updateProfile(plan);
      else await api.onboarding({ ...plan, weightKg: parseNumber(weight), sports: [], injuries: [] });
      router.replace(editing ? '/(tabs)/settings' : '/(tabs)/today');
    } catch (error) {
      setError(getErrorMessage(error, 'Could not save your plan.'));
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <Heading title={TITLES[step]} detail={`Step ${step + 1} of ${TITLES.length}`} />
      {step === 0 && (
        <Card>
          <Field label="Name" placeholder="Your name" value={name} onChangeText={setName} autoCapitalize="words" />
          <Text style={ui.label}>Sex used for calorie estimates</Text>
          <View style={ui.wrap}>
            {SEXES.map(([key, label]) => <Chip key={key} selected={sex === key} label={label} onPress={() => setSex(key)} />)}
          </View>
          <Field label="Date of birth (YYYY-MM-DD)" placeholder="YYYY-MM-DD" value={birthDate} onChangeText={setBirthDate} maxLength={10} />
          <Field label="Height (cm)" keyboardType="decimal-pad" value={height} onChangeText={setHeight} />
          <Field label="Current weight (kg)" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />
        </Card>
      )}
      {step === 1 && (
        <Card>
          <View style={ui.wrap}>
            {PHASES.map(([key, label]) => <Chip key={key} selected={phase === key} label={label} onPress={() => setPhase(key)} />)}
          </View>
          <Field label="Target weight (kg)" keyboardType="decimal-pad" value={target} onChangeText={setTarget} />
        </Card>
      )}
      {step === lastStep && (
        <Card>
          <TextRow label="Name">{name.trim()}</TextRow>
          <TextRow label="Current weight">{weight} kg</TextRow>
          <TextRow label="Goal">{PHASES.find(([key]) => key === phase)?.[1] || phase} · {target} kg</TextRow>
          <Notice tone="warning">Apex provides fitness and nutrition guidance. For pain, injuries, or rehabilitation, consult a qualified clinician.</Notice>
        </Card>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {step < lastStep ? (
        <Action label="Continue" disabled={step === 0 ? !validBasics : !validGoal} onPress={() => setStep(step + 1)} />
      ) : (
        <Action label={saving ? 'Saving…' : editing ? 'Save changes' : 'Start coaching'} disabled={saving} onPress={finish} />
      )}
      {step > 0 && <Action label="Back" secondary disabled={saving} onPress={() => { setStep(step - 1); setError(''); }} />}
      {step === 0 && editing && <Action label="Back to Settings" secondary onPress={() => router.back()} />}
    </>
  );
}
