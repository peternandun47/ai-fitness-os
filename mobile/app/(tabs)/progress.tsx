import { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api, WeeklyReviewResponse } from '../../lib/api';

export default function ProgressScreen() {
  const [review, setReview] = useState<WeeklyReviewResponse | null>(null);
  const [weight, setWeight] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    try {
      setReview(await api.getWeeklyReview());
    } catch (e) {
      console.error(e);
    }
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const logWeight = async () => {
    const w = parseFloat(weight);
    if (isNaN(w)) return;
    await api.logBodyweight(w);
    setWeight('');
    setMsg('Weight logged');
    load();
  };

  const approve = async () => {
    if (!review) return;
    const weekStart = review.metrics.weekStartDate as string;
    await api.approveWeeklyReview(weekStart, review.narrative.proposedCalorieChange);
    setMsg('Targets updated');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Progress</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Log Bodyweight</Text>
        <View style={styles.row}>
          <TextInput style={styles.input} keyboardType="decimal-pad" placeholder="kg" value={weight} onChangeText={setWeight} />
          <TouchableOpacity style={styles.btnSmall} onPress={logWeight}>
            <Text style={styles.btnSmallText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>

      {review && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Weekly Review</Text>
          <Text style={styles.summary}>{review.narrative.summary}</Text>

          {review.narrative.wins.length > 0 && (
            <>
              <Text style={styles.section}>Wins</Text>
              {review.narrative.wins.map((w) => <Text key={w} style={styles.item}>• {w}</Text>)}
            </>
          )}

          {review.narrative.leaks.length > 0 && (
            <>
              <Text style={styles.section}>Leaks</Text>
              {review.narrative.leaks.map((l) => <Text key={l} style={styles.item}>• {l}</Text>)}
            </>
          )}

          <Text style={styles.section}>Adjustment</Text>
          <Text style={styles.item}>{review.narrative.adjustment}</Text>

          {review.narrative.proposedCalorieChange !== 0 && (
            <TouchableOpacity style={styles.btn} onPress={approve}>
              <Text style={styles.btnText}>Approve {review.narrative.proposedCalorieChange > 0 ? '+' : ''}{review.narrative.proposedCalorieChange} kcal</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {msg && <Text style={styles.msg}>{msg}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 16 },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, padding: 12 },
  btnSmall: { backgroundColor: '#2563eb', paddingHorizontal: 16, borderRadius: 8, justifyContent: 'center' },
  btnSmallText: { color: '#fff', fontWeight: '600' },
  summary: { fontSize: 14, color: '#374151', lineHeight: 22, marginBottom: 12 },
  section: { fontSize: 14, fontWeight: '700', marginTop: 12, marginBottom: 4 },
  item: { fontSize: 14, color: '#374151', marginBottom: 4 },
  btn: { backgroundColor: '#16a34a', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700' },
  msg: { color: '#166534', marginTop: 8 },
});
