import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { api } from '../../lib/api';
import { syncHealthKitData } from '../../lib/healthkit';

const MUSCLE_GROUPS = [
  'quads', 'hamstrings', 'glutes', 'calves', 'hip_flexors', 'adductors',
  'chest', 'back', 'shoulders', 'achilles',
];

export default function RecoveryScreen() {
  const [scores, setScores] = useState<Record<string, number>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const setScore = (mg: string, delta: number) => {
    setScores((s) => ({ ...s, [mg]: Math.max(0, Math.min(10, (s[mg] ?? 0) + delta)) }));
  };

  const save = async () => {
    const entries = Object.entries(scores).filter(([, v]) => v > 0).map(([muscleGroup, score]) => ({ muscleGroup, score }));
    if (entries.length === 0) return;
    try {
      await api.logSoreness(entries);
      setMessage('Soreness logged');
    } catch (e) {
      setMessage(String(e));
    }
  };

  const syncHealth = async () => {
    const res = await syncHealthKitData();
    setSyncMsg(res.message);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Recovery Check-in</Text>
      <Text style={styles.subtitle}>Rate soreness 0–10 by muscle group</Text>

      {MUSCLE_GROUPS.map((mg) => (
        <View key={mg} style={styles.row}>
          <Text style={styles.muscle}>{mg.replace('_', ' ')}</Text>
          <View style={styles.controls}>
            <TouchableOpacity style={styles.btnSmall} onPress={() => setScore(mg, -1)}>
              <Text>-</Text>
            </TouchableOpacity>
            <Text style={styles.score}>{scores[mg] ?? 0}</Text>
            <TouchableOpacity style={styles.btnSmall} onPress={() => setScore(mg, 1)}>
              <Text>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      <TouchableOpacity style={styles.btn} onPress={save}>
        <Text style={styles.btnText}>Save Soreness</Text>
      </TouchableOpacity>

      {message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.divider} />

      <Text style={styles.sectionTitle}>HealthKit (v2)</Text>
      <TouchableOpacity style={styles.btnOutline} onPress={syncHealth}>
        <Text style={styles.btnOutlineText}>Sync Apple Health</Text>
      </TouchableOpacity>
      {syncMsg && <Text style={styles.msg}>{syncMsg}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { fontSize: 14, color: '#666', marginBottom: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  muscle: { fontSize: 15, textTransform: 'capitalize', flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btnSmall: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center' },
  score: { fontSize: 18, fontWeight: '700', width: 24, textAlign: 'center' },
  btn: { backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 20 },
  btnText: { color: '#fff', fontWeight: '700' },
  btnOutline: { borderWidth: 1, borderColor: '#2563eb', padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 8 },
  btnOutlineText: { color: '#2563eb', fontWeight: '600' },
  msg: { marginTop: 12, color: '#374151', fontSize: 14 },
  divider: { height: 1, backgroundColor: '#e5e7eb', marginVertical: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
});
