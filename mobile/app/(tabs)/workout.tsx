import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { api } from '../../lib/api';

export default function WorkoutLogScreen() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const log = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await api.logWorkout(text);
      const s = res.session;
      setResult(
        `Logged workout\nFatigue: ${s.fatigueScore}/10\nVolume: ${Math.round(s.totalVolumeKg)} kg\nTags: ${(s.tags || []).join(', ') || 'none'}`
      );
      setText('');
    } catch (e) {
      setResult(`Error: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Log Workout</Text>
      <Text style={styles.subtitle}>Dictate sets, reps, load, and RPE</Text>

      <TextInput
        style={styles.input}
        multiline
        placeholder="Leg day: squats 4x8 at 100kg RPE 8, leg press 3x12..."
        value={text}
        onChangeText={setText}
      />

      <TouchableOpacity style={styles.btn} onPress={log} disabled={loading}>
        <Text style={styles.btnText}>{loading ? 'Logging...' : 'Log Workout'}</Text>
      </TouchableOpacity>

      {result && (
        <View style={styles.result}>
          <Text style={styles.resultText}>{result}</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#666', marginBottom: 16 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, padding: 16, minHeight: 120, textAlignVertical: 'top', fontSize: 16 },
  btn: { backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  result: { marginTop: 16, padding: 16, backgroundColor: '#dbeafe', borderRadius: 12 },
  resultText: { fontSize: 14, color: '#1e40af', lineHeight: 22 },
});
