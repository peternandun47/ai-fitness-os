import { View, Text, StyleSheet } from 'react-native';

interface RingProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  color: string;
}

export function ProgressRing({ label, current, target, unit, color }: RingProps) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const remaining = Math.max(0, target - current);

  return (
    <View style={styles.container}>
      <View style={[styles.ring, { borderColor: color }]}>
        <Text style={styles.pct}>{pct}%</Text>
      </View>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.detail}>{current} / {target}{unit}</Text>
      <Text style={styles.remaining}>{remaining}{unit} left</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', flex: 1 },
  ring: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pct: { fontSize: 18, fontWeight: '700', color: '#111' },
  label: { fontSize: 14, fontWeight: '600', color: '#333' },
  detail: { fontSize: 12, color: '#666', marginTop: 2 },
  remaining: { fontSize: 12, color: '#888' },
});
