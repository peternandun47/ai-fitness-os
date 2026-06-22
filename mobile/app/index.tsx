import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { Redirect } from 'expo-router';
import { api, setUserId, getUserId } from '../lib/api';

export default function Index() {
  const [ready, setReady] = useState(false);
  const [onboarded, setOnboarded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        let uid = getUserId();
        if (!uid) {
          const demo = await api.demoAuth();
          setUserId(demo.userId);
          uid = demo.userId;
        }
        const profile = await api.getProfile();
        setOnboarded(!!profile.user?.onboarding_completed_at);
      } catch {
        setOnboarded(false);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return <Redirect href={onboarded ? '/(tabs)/today' : '/onboarding'} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },
});
