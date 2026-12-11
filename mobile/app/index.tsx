import { useState } from 'react';
import { Redirect } from 'expo-router';
import { Action, Card, Screen, Heading, LoadState, Notice } from '../components/Screen';
import { ApiError, api, clearExpiredSession, ensureGuestSession } from '../lib/api';
import { getErrorMessage, useFocusedData } from '../lib/useFocusedData';

async function startup() {
  await ensureGuestSession();
  try {
    return await api.getProfile();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return 'expired' as const;
    throw error;
  }
}

export default function Index() {
  const { data, error, reload } = useFocusedData(startup, 'Could not connect to Apex.');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  if (data === 'expired') return (
    <Screen>
      <Heading title="Apex" />
      <Card title="Guest session expired">
        <Notice tone="warning">A new guest session opens a separate profile.</Notice>
        {resetError && <Notice tone="error">{resetError}</Notice>}
        <Action label={resetting ? 'Opening Apex…' : 'Start a new guest session'} disabled={resetting} onPress={async () => {
          setResetting(true);
          setResetError('');
          try {
            await clearExpiredSession();
            await reload();
          } catch (error) {
            setResetError(getErrorMessage(error, 'Could not reset guest access.'));
          } finally {
            setResetting(false);
          }
        }} />
      </Card>
    </Screen>
  );
  if (data) {
    return <Redirect href={data.user?.onboarding_completed_at ? '/(tabs)/today' : '/onboarding'} />;
  }

  return (
    <Screen>
      <Heading title="Apex" />
      <LoadState label={error ? 'Could not open Apex' : 'Opening Apex…'} error={error} onRetry={reload} />
    </Screen>
  );
}
