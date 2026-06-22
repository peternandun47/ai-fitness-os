import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { api, TodayResponse } from '../../lib/api';
import { ProgressRing } from '../../components/ProgressRing';

export default function TodayScreen() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      setData(await api.getToday());
    } catch (e) {
      console.error(e);
    }
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!data) {
    return <View style={styles.center}><Text>Loading...</Text></View>;
  }

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <View style={styles.header}>
        <Text style={styles.date}>{data.date}</Text>
        <View style={[styles.badge, badgeColor(data.dayType)]}>
          <Text style={styles.badgeText}>{data.dayType.toUpperCase()} DAY</Text>
        </View>
      </View>

      <View style={[styles.recoveryCard, recoveryColor(data.recoveryBand)]}>
        <Text style={styles.recoveryLabel}>Recovery: {data.recoveryBand}</Text>
        <Text style={styles.recoveryDetail}>{data.recommendations.recovery}</Text>
      </View>

      <View style={styles.rings}>
        <ProgressRing label="Calories" current={data.nutrition.caloriesEaten} target={data.nutrition.caloriesTarget} unit="" color="#2563eb" />
        <ProgressRing label="Protein" current={data.nutrition.proteinEaten} target={data.nutrition.proteinTarget} unit="g" color="#16a34a" />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Today's Plan</Text>
        <Text style={styles.cardBody}>Workout: {data.recommendations.workout}</Text>
        <Text style={styles.cardBody}>Cardio: {data.recommendations.cardio}</Text>
      </View>

      {Object.keys(data.soreness).length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Soreness</Text>
          {Object.entries(data.soreness).map(([mg, score]) => (
            <Text key={mg} style={styles.cardBody}>{mg}: {score}/10</Text>
          ))}
        </View>
      )}

      <TouchableOpacity style={styles.cta} onPress={() => router.push('/(tabs)/chat')}>
        <Text style={styles.ctaText}>Ask your coach</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function badgeColor(dayType: string) {
  if (dayType === 'leg') return { backgroundColor: '#dbeafe' };
  if (dayType === 'rest') return { backgroundColor: '#f3f4f6' };
  return { backgroundColor: '#dcfce7' };
}

function recoveryColor(band: string) {
  if (band === 'poor') return { backgroundColor: '#fee2e2' };
  if (band === 'moderate') return { backgroundColor: '#fef3c7' };
  return { backgroundColor: '#dcfce7' };
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  date: { fontSize: 22, fontWeight: '700', color: '#111' },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#374151' },
  recoveryCard: { marginHorizontal: 20, padding: 16, borderRadius: 12, marginBottom: 16 },
  recoveryLabel: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  recoveryDetail: { fontSize: 13, color: '#374151' },
  rings: { flexDirection: 'row', paddingHorizontal: 20, marginBottom: 20 },
  card: { marginHorizontal: 20, marginBottom: 12, backgroundColor: '#fff', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  cardBody: { fontSize: 14, color: '#374151', marginBottom: 4 },
  cta: { margin: 20, backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
