import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Action, Card, Heading, LoadState, Screen, TextRow, palette, ui } from '../../components/Screen';
import { api } from '../../lib/api';
import { useFocusedData } from '../../lib/useFocusedData';

const PLAN_TITLES: Record<string, string> = {
  push: 'Ready to push',
  cap: 'Cap the intensity',
  recover: 'Prioritize recovery',
};

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export default function TodayScreen() {
  const { data, error, loading, reload } = useFocusedData(api.getToday, 'Could not load your daily plan.');
  const date = data && new Date(data.date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  return (
    <Screen refreshControl={<RefreshControl refreshing={Boolean(data) && loading} onRefresh={reload} tintColor={palette.primary} />}>
      <Heading title={data?.greeting || 'Today'} detail={date || undefined} />
      <View style={styles.actions}>
        <Action label="Log a meal" icon="restaurant-outline" secondary onPress={() => router.navigate({
          pathname: '/(tabs)/chat', params: { meal: String(Date.now()) },
        })} />
        <Action label="Log a workout" icon="barbell-outline" secondary onPress={() => router.navigate('/(tabs)/workout')} />
      </View>
      {(!data || error) && (
        <LoadState label={error ? data ? 'Showing your last update' : 'Could not load Today' : 'Loading Today…'} error={error} onRetry={reload} />
      )}

      {data && (
        <>
          <View style={styles.hero}>
            <View style={styles.kicker}>
              <Ionicons name="heart-outline" size={17} color={palette.lime} />
              <Text style={styles.kickerText}>Daily plan</Text>
            </View>
            <Text style={styles.heroTitle} accessibilityRole="header">
              {PLAN_TITLES[data.verdict ?? ''] ?? 'Your plan for today'}
            </Text>
            <Text style={styles.heroText}>{data.coachBrief?.heroSummary || data.headline || data.recommendations.recovery}</Text>
            <View style={styles.metrics}>
              <Metric label="Calories" current={data.nutrition.caloriesEaten} target={data.nutrition.caloriesTarget} unit="kcal" color="#ffd292" />
              <Metric label="Protein" current={data.nutrition.proteinEaten} target={data.nutrition.proteinTarget} unit="g" color="#d5c5ff" />
            </View>
          </View>
          <Action label="Ask Coach" icon="chatbubble-outline" onPress={() => router.navigate('/(tabs)/chat')} />
          <Card title="Training and recovery">
            <Text style={ui.body}>{formatLabel(data.dayType)} day · {formatLabel(data.recoveryBand)} recovery</Text>
            <TextRow label="Workout">{data.recommendations.workout}</TextRow>
            <TextRow label="Cardio">{data.recommendations.cardio}</TextRow>
            <TextRow label="Recovery">{data.recommendations.recovery}</TextRow>
          </Card>
          {Object.keys(data.soreness).length > 0 && (
            <Card title="Soreness">
              {Object.entries(data.soreness).map(([muscle, score]) => (
                <Text key={muscle} style={ui.body}>{formatLabel(muscle)} · {score}/10</Text>
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

function formatLabel(value: string) {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Metric({ label, current, target, unit, color }: {
  label: string; current: number; target: number; unit: string; color: string;
}) {
  const ratio = target > 0 ? Math.min(100, Math.max(0, current / target * 100)) : 0;
  const delta = Math.abs(target - current);
  const status = current > target ? 'over' : 'left';
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricLabel, { color }]}>{label} {status}</Text>
      <Text style={styles.value}>{number.format(delta)} <Text style={styles.unit}>{unit}</Text></Text>
      <View accessible={false} style={styles.track}>
        <View style={{ width: `${ratio}%`, height: 4, backgroundColor: color }} />
      </View>
      <Text style={styles.unit}>{number.format(current)} / {number.format(target)} {unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 8, flexDirection: 'row', flexWrap: 'wrap' },
  hero: { backgroundColor: palette.hero, borderRadius: 20, padding: 18, gap: 12 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  kickerText: { color: palette.lime, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, fontSize: 11 },
  heroTitle: { color: palette.heroText, fontSize: 30, fontWeight: '800', letterSpacing: -1.1 },
  heroText: { color: '#d4e7dc', fontSize: 15, lineHeight: 22 },
  metrics: { flexDirection: 'row', gap: 10 },
  metric: { flex: 1, gap: 7, padding: 12, borderWidth: 1, borderColor: '#486d5f', borderRadius: 12, backgroundColor: '#214539' },
  metricLabel: { fontSize: 13, fontWeight: '700' },
  value: { color: palette.heroText, fontSize: 24, fontWeight: '800' },
  unit: { color: '#d4e7dc', fontSize: 12, fontWeight: '600' },
  track: { height: 4, borderRadius: 4, overflow: 'hidden', backgroundColor: '#537467' },
});
