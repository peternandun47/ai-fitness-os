import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, ensureAuth } from '../lib/api';

export default function RequireOnboarding() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'needs_onboarding' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        setStatus((current) => {
          if (current !== 'loading') return current;
          setErrorMessage('Startup is taking longer than expected. Check that the API is running on this server.');
          return 'error';
        });
      }
    }, 12_000);

    (async () => {
      try {
        await ensureAuth();
        const profile = await api.getProfile();
        if (!cancelled) {
          setStatus(profile.user?.onboarding_completed_at ? 'ready' : 'needs_onboarding');
        }
      } catch (e) {
        if (!cancelled) {
          setErrorMessage(String(e));
          setStatus('error');
        }
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [location.pathname]);

  if (status === 'loading') {
    return (
      <div className="loading-screen hero-page-ambient">
        <div className="brand-mark" style={{ width: 48, height: 48, fontSize: '0.75rem' }}>AF</div>
        <div className="loading-mark">Fitness OS</div>
        <div className="loading-bar" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="loading-screen">
        <div className="brand-mark" style={{ width: 48, height: 48, fontSize: '0.75rem' }}>AF</div>
        <p className="page-subtitle" style={{ marginTop: '0.75rem' }}>{errorMessage}</p>
        <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  if (status === 'needs_onboarding') {
    return <Navigate to="/onboarding" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
