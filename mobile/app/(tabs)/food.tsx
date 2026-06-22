import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { api } from '../../lib/api';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

export default function FoodLogScreen() {
  const [text, setText] = useState('');
  const [mealType, setMealType] = useState<(typeof MEAL_TYPES)[number]>('lunch');
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const log = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await api.logFood(text, mealType);
      setResult(`Logged: ~${Math.round(res.totals.caloriesBest)} kcal, ${res.totals.proteinBest}g protein\nConfidence: ${Math.round(res.totals.confidence * 100)}%`);
      setText('');
    } catch (e) {
      setResult(`Error: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Log Food</Text>
      <Text style={styles.subtitle}>Describe your meal. Indian home food supported with ranges.</Text>

      <View style={styles.row}>
        {MEAL_TYPES.map((t) => (
          <TouchableOpacity key={t} style={[styles.chip, mealType === t && styles.chipActive]} onPress={() => setMealType(t)}>
            <Text style={[styles.chipText, mealType === t && styles.chipTextActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TextInput
        style={styles.input}
        multiline
        placeholder="e.g. 2 roti, rajma, little ghee, cucumber raita"
        value={text}
        onChangeText={setText}
      />

      <TouchableOpacity style={styles.btn} onPress={log} disabled={loading}>
        <Text style={styles.btnText}>{loading ? 'Logging...' : 'Log Meal'}</Text>
      </TouchableOpacity>

      {result && (
        <View style={styles.result}>
          <Text style={styles.resultText}>{result}</Text>
        </View>
      )}

      <View style={styles.examples}>
        <Text style={styles.examplesTitle}>Examples</Text>
        {[
          'Two eggs, brown bread, black coffee, small bowl curd',
          '4 idli with sambar and coconut chutney',
          'Chicken curry, 1 cup rice, salad',
        ].map((ex) => (
          <TouchableOpacity key={ex} onPress={() => setText(ex)}>
            <Text style={styles.example}>{ex}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#666', marginBottom: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#e5e7eb' },
  chipActive: { backgroundColor: '#2563eb' },
  chipText: { fontSize: 13, color: '#374151', textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 16, minHeight: 120, textAlignVertical: 'top', fontSize: 16 },
  btn: { backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  result: { marginTop: 16, padding: 16, backgroundColor: '#dcfce7', borderRadius: 12 },
  resultText: { fontSize: 14, color: '#166534', lineHeight: 22 },
  examples: { marginTop: 24 },
  examplesTitle: { fontSize: 14, fontWeight: '600', marginBottom: 8, color: '#666' },
  example: { fontSize: 14, color: '#2563eb', marginBottom: 8 },
});
