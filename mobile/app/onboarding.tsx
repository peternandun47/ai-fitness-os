import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { api, setUserId } from '../lib/api';

export default function OnboardingScreen() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [weight, setWeight] = useState('80');
  const [height, setHeight] = useState('175');
  const [phase, setPhase] = useState('recomp');
  const [targetWeight, setTargetWeight] = useState('75');
  const [loading, setLoading] = useState(false);

  const finish = async () => {
    setLoading(true);
    try {
      const demo = await api.demoAuth();
      setUserId(demo.userId);

      await api.onboarding({
        name: name || 'User',
        sex: 'male',
        birthDate: '1990-01-01',
        heightCm: parseFloat(height),
        weightKg: parseFloat(weight),
        phaseType: phase,
        targetWeightKg: parseFloat(targetWeight),
        sports: ['pickleball'],
        injuries: [
          { bodyArea: 'shoulder', status: 'monitor', description: 'Shoulder laxity', restrictedMovements: ['heavy_dips'] },
        ],
        legDayBump: 200,
      });

      router.replace('/(tabs)/today');
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const steps = [
    <View key="0">
      <Text style={styles.title}>Welcome to AI Fitness OS</Text>
      <Text style={styles.body}>Chat logs your food and workouts. The ledger computes. The coach explains with numbers you can trust.</Text>
    </View>,
    <View key="1">
      <Text style={styles.title}>About you</Text>
      <Text style={styles.label}>Name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name" />
      <Text style={styles.label}>Weight (kg)</Text>
      <TextInput style={styles.input} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
      <Text style={styles.label}>Height (cm)</Text>
      <TextInput style={styles.input} value={height} onChangeText={setHeight} keyboardType="number-pad" />
    </View>,
    <View key="2">
      <Text style={styles.title}>Your goal</Text>
      {['recomp', 'cut', 'lean_bulk', 'maintain'].map((p) => (
        <TouchableOpacity key={p} style={[styles.option, phase === p && styles.optionActive]} onPress={() => setPhase(p)}>
          <Text style={[styles.optionText, phase === p && styles.optionTextActive]}>{p.replace('_', ' ')}</Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.label}>Target weight (kg)</Text>
      <TextInput style={styles.input} value={targetWeight} onChangeText={setTargetWeight} keyboardType="decimal-pad" />
    </View>,
    <View key="3">
      <Text style={styles.title}>Disclaimer</Text>
      <Text style={styles.body}>This app provides fitness and nutrition guidance, not medical advice. See a doctor for pain, injury, or post-surgical rehab.</Text>
    </View>,
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {steps[step]}

      <View style={styles.nav}>
        {step > 0 && (
          <TouchableOpacity style={styles.btnOutline} onPress={() => setStep(step - 1)}>
            <Text style={styles.btnOutlineText}>Back</Text>
          </TouchableOpacity>
        )}
        {step < steps.length - 1 ? (
          <TouchableOpacity style={styles.btn} onPress={() => setStep(step + 1)}>
            <Text style={styles.btnText}>Continue</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.btn} onPress={finish} disabled={loading}>
            <Text style={styles.btnText}>{loading ? 'Setting up...' : 'Start coaching'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  content: { padding: 24, paddingTop: 60 },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 12, color: '#111' },
  body: { fontSize: 16, color: '#374151', lineHeight: 24 },
  label: { fontSize: 14, color: '#666', marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 14, fontSize: 16 },
  option: { padding: 16, borderRadius: 10, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 8, backgroundColor: '#fff' },
  optionActive: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  optionText: { fontSize: 16, textTransform: 'capitalize' },
  optionTextActive: { color: '#2563eb', fontWeight: '600' },
  nav: { flexDirection: 'row', gap: 12, marginTop: 32 },
  btn: { flex: 1, backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  btnOutline: { flex: 1, borderWidth: 1, borderColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnOutlineText: { color: '#2563eb', fontWeight: '600' },
});
