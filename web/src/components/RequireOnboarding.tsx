import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, ensureAuth } from '../lib/api';
import { getCachedOnboardingStatus, resolveOnboardingGate } from '../lib/auth-gate';
import { APP_NAME } from '../lib/brand';
import { BrandLogo } from './BrandLogo';

type GateStatus = 'loading' | 'ready' | 'needs_onboarding' | 'error';

function initialGateStatus(): GateStatus {
  const cached = getCachedOnboardingStatus();
  if (cached === 'ready') return 'ready';
  if (cached === 'needs_onboarding') return 'needs_onboarding';
  return 'loading';
}

export default function RequireOnboarding() {
  const [status, setStatus] = useState<GateStatus>(initialGateStatus);
  const [errorMessage, setErrorMessage] = useState('');
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;

    const cached = getCachedOnboardingStatus();
    if (cached) {
      setStatus(cached);
      return;
    }

    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        setStatus((current) => {
          if (current !== 'loading') return current;
          setErrorMessage('Startup is taking longer than expected. Check that the API is running on this server.');
          return 'error';
        });
      }
    }, 12_000);

    void resolveOnboardingGate(async () => {
      await ensureAuth();
      const profile = await api.getProfile();
      return profile.user?.onboarding_completed_at ? 'ready' : 'needs_onboarding';
    })
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch((e) => {
        if (!cancelled) {
          setErrorMessage(String(e));
          setStatus('error');
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, []);

  if (status === 'loading') {
    return (
      <div className="loading-screen hero-page-ambient">
        <BrandLogo size={48} />
        <div className="loading-mark">{APP_NAME}</div>
        <div className="loading-bar" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="loading-screen">
        <BrandLogo size={48} />
        <p className="page-subtitle" style={{ marginTop: '0.75rem' }}>{errorMessage}</p>
        <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  if (status === 'needs_onboarding') {
    const returnTo = location.pathname + location.search + location.hash;
    return <Navigate to={`/onboarding?${new URLSearchParams({ returnTo })}`} replace />;
  }

  return <Outlet />;
}
