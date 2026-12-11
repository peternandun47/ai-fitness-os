import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { Action, Card, Field, Heading, LoadState, Notice, Screen, TextRow, ui } from '../../components/Screen';
import { api } from '../../lib/api';
import { getErrorMessage, useFocusedData } from '../../lib/useFocusedData';

const value = (input: number | null | undefined) => input == null ? '' : String(input);

export default function SettingsScreen() {
  const { data, error, reload } = useFocusedData(api.getProfile, 'Could not load your profile.');
  const [calories, setCalories] = useState('');
  const [bump, setBump] = useState('');
  const [protein, setProtein] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; failed?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const edited = useRef(false);
  const writing = useRef(false);

  useEffect(() => {
    if (!data || edited.current) return;
    setCalories(value(data.profile?.base_calories_kcal));
    setBump(value(data.profile?.leg_day_calorie_bump));
    setProtein(value(data.profile?.base_protein_g));
  }, [data]);

  const valid = /^\d+$/.test(calories) && Number(calories) > 0
    && /^\d+$/.test(protein) && Number(protein) > 0
    && /^\d+$/.test(bump);
  const save = async () => {
    if (!valid || writing.current) return;
    writing.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateTargets({
        baseCalories: Number(calories),
        legDayBump: Number(bump),
        baseProtein: Number(protein),
      });
      edited.current = false;
      setFeedback({ text: 'Targets saved.' });
      await reload();
    } catch (error) {
      setFeedback({ text: getErrorMessage(error, 'Could not save your targets.'), failed: true });
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  const injuries = data?.snapshot?.injuries ?? data?.injuries?.map((injury) => ({
    ...injury, bodyArea: injury.bodyArea ?? injury.body_area ?? '',
  })) ?? [];

  return (
    <Screen>
      <Heading title="Profile and targets" />
      {(!data || error) && <LoadState label={error ? 'Could not refresh your profile' : 'Loading profile…'} error={error} onRetry={reload} />}
      {data && (
        <>
          <Card title="Nutrition targets">
            <Field label="Base calories (kcal)" keyboardType="number-pad" editable={!saving} value={calories} onChangeText={(input) => { edited.current = true; setCalories(input); }} />
            <Field label="Leg-day increase (kcal)" keyboardType="number-pad" editable={!saving} value={bump} onChangeText={(input) => { edited.current = true; setBump(input); }} />
            <Field label="Daily protein (g)" keyboardType="number-pad" editable={!saving} value={protein} onChangeText={(input) => { edited.current = true; setProtein(input); }} />
            <Action label={saving ? 'Saving…' : 'Save targets'} disabled={saving || !valid} onPress={save} />
            {feedback && <Notice tone={feedback.failed ? 'error' : 'info'}>{feedback.text}</Notice>}
          </Card>
          <Card title="Injuries and constraints">
            {injuries.length === 0 && <Text style={ui.body}>No injuries logged.</Text>}
            {injuries.map((injury, i) => (
              <TextRow key={injury.bodyArea + i} label={`${injury.bodyArea.replace(/_/g, ' ')} · ${injury.status}`}>
                {injury.description}
              </TextRow>
            ))}
            <Action label="Tell Coach about a constraint" secondary onPress={() => router.navigate('/(tabs)/chat')} />
          </Card>
          <Action label="Edit profile and goal" secondary onPress={() => router.push('/onboarding')} />
        </>
      )}
    </Screen>
  );
}
