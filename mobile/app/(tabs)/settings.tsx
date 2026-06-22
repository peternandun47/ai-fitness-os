import { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../lib/api';

export default function SettingsScreen() {
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [baseCalories, setBaseCalories] = useState('');
  const [legBump, setLegBump] = useState('');
  const [protein, setProtein] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getProfile().then((p) => {
      setProfile(p);
      const prof = p.profile as Record<string, number>;
      setBaseCalories(String(prof?.base_calories_kcal ?? 2150));
      setLegBump(String(prof?.leg_day_calorie_bump ?? 200));
      setProtein(String(prof?.base_protein_g ?? 165));
    });
  }, []);

  const save = async () => {
    await api.updateTargets({
      baseCalories: parseInt(baseCalories, 10),
      legDayBump: parseInt(legBump, 10),
      baseProtein: parseInt(protein, 10),
    });
    setMsg('Targets updated');
  };

  const injuries = (profile?.injuries as Array<{ body_area: string; status: string; description: string }>) ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Profile & Constraints</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Base calories (non-leg days)</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={baseCalories} onChangeText={setBaseCalories} />

        <Text style={styles.label}>Leg day calorie bump</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={legBump} onChangeText={setLegBump} />

        <Text style={styles.label}>Daily protein target (g)</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={protein} onChangeText={setProtein} />

        <TouchableOpacity style={styles.btn} onPress={save}>
          <Text style={styles.btnText}>Save Targets</Text>
        </TouchableOpacity>
        {msg && <Text style={styles.msg}>{msg}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Active Injuries & Constraints</Text>
        {injuries.length === 0 ? (
          <Text style={styles.empty}>No injuries logged. Update via chat: "Wrist post-surgery, no heavy grip for 4 weeks"</Text>
        ) : (
          injuries.map((i) => (
            <View key={i.body_area} style={styles.injury}>
              <Text style={styles.injuryTitle}>{i.body_area}: {i.status}</Text>
              <Text style={styles.injuryDesc}>{i.description}</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.disclaimer}>
        <Text style={styles.disclaimerText}>
          AI Fitness OS provides fitness and nutrition guidance, not medical advice.
          Consult a physician or PT for injury treatment.
        </Text>
      </View>

      <TouchableOpacity style={styles.link} onPress={() => router.push('/onboarding')}>
        <Text style={styles.linkText}>Re-run onboarding</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  card: { backgroundColor: '#fff', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 16 },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  label: { fontSize: 13, color: '#666', marginBottom: 4, marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, padding: 12, fontSize: 16 },
  btn: { backgroundColor: '#2563eb', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700' },
  msg: { marginTop: 8, color: '#166534' },
  injury: { marginBottom: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  injuryTitle: { fontWeight: '600', textTransform: 'capitalize' },
  injuryDesc: { fontSize: 13, color: '#666', marginTop: 2 },
  empty: { fontSize: 13, color: '#666', lineHeight: 20 },
  disclaimer: { padding: 16, backgroundColor: '#fef3c7', borderRadius: 12, marginBottom: 16 },
  disclaimerText: { fontSize: 12, color: '#92400e', lineHeight: 18 },
  link: { alignItems: 'center', padding: 12 },
  linkText: { color: '#2563eb' },
});
