import { useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { router } from 'expo-router';
import { Action, Card, Field, Heading, Notice, Screen } from '../../components/Screen';
import { api } from '../../lib/api';
import { getErrorMessage } from '../../lib/useFocusedData';

export default function WorkoutLogScreen() {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; tone: 'info' | 'warning' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  const log = async () => {
    if (!text.trim() || writing.current) return;
    writing.current = true;
    setSaving(true);
    setFeedback(null);
    Keyboard.dismiss();
    try {
      const response = await api.logWorkout(text.trim());
      if (response.logged === false) {
        setFeedback({
          message: response.needsClarification?.join(' ') || 'Add more detail about your exercises and sets.',
          tone: 'warning',
        });
        return;
      }
      const workout = response.session;
      setFeedback({
        message: `Workout logged · ${Math.round(workout.totalVolumeKg).toLocaleString()} kg total · fatigue ${workout.fatigueScore}/10`,
        tone: 'info',
      });
      setText('');
    } catch (error) {
      setFeedback({ message: getErrorMessage(error, 'Could not log this workout.'), tone: 'error' });
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Heading title="Log a workout" detail="Include sets, reps, and weight where you have them." />
      <Card title="Workout details">
        <Field
          label="What did you train?"
          multiline
          placeholder="Squats 4×8 at 100 kg, RPE 8"
          value={text}
          onChangeText={setText}
          editable={!saving}
        />
        <Action label={saving ? 'Logging…' : 'Log workout'} disabled={saving || !text.trim()} onPress={log} />
        {feedback && <Notice tone={feedback.tone}>{feedback.message}</Notice>}
      </Card>
      <Action label="Log with Coach" icon="chatbubble-outline" secondary onPress={() => router.navigate('/(tabs)/chat')} />
    </Screen>
  );
}
