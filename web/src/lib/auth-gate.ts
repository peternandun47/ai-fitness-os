/** Cached onboarding gate — avoids re-checking auth on every client-side navigation. */

export type OnboardingGateStatus = 'ready' | 'needs_onboarding';

let cachedStatus: OnboardingGateStatus | null = null;
let inFlight: Promise<OnboardingGateStatus> | null = null;

export function getCachedOnboardingStatus(): OnboardingGateStatus | null {
  return cachedStatus;
}

export function invalidateOnboardingGate(): void {
  cachedStatus = null;
  inFlight = null;
}

export async function resolveOnboardingGate(
  check: () => Promise<OnboardingGateStatus>
): Promise<OnboardingGateStatus> {
  if (cachedStatus) return cachedStatus;
  if (!inFlight) {
    inFlight = check()
      .then((status) => {
        cachedStatus = status;
        return status;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}
