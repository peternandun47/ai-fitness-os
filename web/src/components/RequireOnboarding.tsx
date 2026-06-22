import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, ensureAuth } from '../lib/api';

export default function RequireOnboarding() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'needs_onboarding'>('loading');
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureAuth();
        const profile = await api.getProfile();
        if (!cancelled) {
          setStatus(profile.user?.onboarding_completed_at ? 'ready' : 'needs_onboarding');
        }
      } catch {
        if (!cancelled) setStatus('needs_onboarding');
      }
    })();
    return () => { cancelled = true; };
  }, [location.pathname]);

  if (status === 'loading') {
    return (
      <div className="loading-screen">
        <div className="loading-mark">Fitness OS</div>
        <div className="loading-bar" />
      </div>
    );
  }

  if (status === 'needs_onboarding') {
    return <Navigate to="/onboarding" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
