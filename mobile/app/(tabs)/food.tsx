import { useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { router } from 'expo-router';
import { Action, Card, Chip, Field, Heading, Notice, Screen, ui } from '../../components/Screen';
import { api } from '../../lib/api';
import { getErrorMessage } from '../../lib/useFocusedData';

const MEALS = [
  ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack'],
] as const;

const EXAMPLES = [
  'Two eggs, brown bread, black coffee, small bowl curd',
  '4 idli with sambar and coconut chutney',
  'Chicken curry, 1 cup rice, salad',
];

export default function FoodLogScreen() {
  const [text, setText] = useState('');
  const [meal, setMeal] = useState<(typeof MEALS)[number][0]>('lunch');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  const log = async () => {
    if (!text.trim() || writing.current) return;
    writing.current = true;
    setSaving(true);
    setResult('');
    setError('');
    Keyboard.dismiss();
    try {
      const response = await api.logFood(text.trim(), meal);
      const { caloriesBest, proteinBest, confidence } = response.totals;
      const summary = `Meal logged · ~${Math.round(caloriesBest)} kcal · ${proteinBest} g protein · ${Math.round(confidence * 100)}% confidence`;
      setResult([summary, ...(response.needsClarification ?? [])].join('\n'));
      setText('');
    } catch (error) {
      setError(getErrorMessage(error, 'Could not log this meal.'));
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Heading title="Log a meal" detail="Include portions for a better estimate." />
      <Card title="Meal details">
        <View style={ui.wrap} accessibilityLabel="Meal type">
          {MEALS.map(([value, label]) => (
            <Chip key={value} label={label} selected={value === meal} disabled={saving} onPress={() => setMeal(value)} />
          ))}
        </View>
        <Field
          label="What did you eat?"
          multiline
          placeholder="2 roti, a bowl of rajma, cucumber raita"
          value={text}
          onChangeText={setText}
          editable={!saving}
        />
        <Action label={saving ? 'Logging…' : 'Log meal'} disabled={saving || !text.trim()} onPress={log} />
        {error ? <Notice tone="error">{error}</Notice> : result ? <Notice>{result}</Notice> : null}
      </Card>
      <Card title="Examples">
        {EXAMPLES.map((example) => <Chip key={example} label={example} disabled={saving} onPress={() => setText(example)} />)}
      </Card>
      <Action label="Log with Coach" icon="chatbubble-outline" secondary onPress={() => router.navigate('/(tabs)/chat')} />
    </Screen>
  );
}
