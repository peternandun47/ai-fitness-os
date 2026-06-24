import type { NavigateFunction } from 'react-router-dom';
import { ensureAuth, isOnboardingComplete } from './api';

export async function enterApp(navigate: NavigateFunction) {
  await ensureAuth();
  const complete = await isOnboardingComplete();
  navigate(complete ? '/today' : '/onboarding', { replace: true });
}
