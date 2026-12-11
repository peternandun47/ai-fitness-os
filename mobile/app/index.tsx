import { Redirect } from 'expo-router';
import { Screen, Heading, LoadState } from '../components/Screen';
import { api, ensureDemoSession } from '../lib/api';
import { useFocusedData } from '../lib/useFocusedData';

async function startup() {
  await ensureDemoSession();
  return api.getProfile();
}

export default function Index() {
  const { data, error, reload } = useFocusedData(startup, 'Could not connect to Apex.');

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
