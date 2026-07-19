import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { BrandLogo } from '../components/BrandLogo';
import { APP_NAME } from '../lib/brand';
import { invalidateOnboardingGate } from '../lib/auth-gate';
import { api, ensureAuth, isOnboardingComplete, setUserId } from '../lib/api';

export default function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working');

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const token = searchParams.get('token');
      const linkError = searchParams.get('error');

      if (linkError) {
        if (!cancelled) {
          const message =
            linkError === 'cancelled'
              ? 'Sign-in was cancelled.'
              : linkError === 'google_failed'
                ? 'Google sign-in failed. Try again.'
                : 'This sign-in link is invalid or has expired.';
          setError(message);
          setStatus('error');
        }
        return;
      }

      try {
        if (token) {
          const result = await api.verifyMagicLink(token);
          setUserId(result.userId);
          invalidateOnboardingGate();
          const complete = await isOnboardingComplete();
          if (!cancelled) {
            setStatus('done');
            navigate(complete ? '/today' : '/onboarding', { replace: true });
          }
          return;
        }

        if (searchParams.get('ok') === '1') {
          await ensureAuth();
          invalidateOnboardingGate();
          const complete = await isOnboardingComplete();
          if (!cancelled) {
            setStatus('done');
            navigate(complete ? '/today' : '/onboarding', { replace: true });
          }
          return;
        }

        if (!cancelled) {
          setError('Missing sign-in token.');
          setStatus('error');
        }
      } catch (e) {
        if (!cancelled) {
          setError(String(e));
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <div className="login-page hero-page-ambient">
      <div className="login-card">
        <div className="login-brand">
          <BrandLogo size={40} />
          <span>{APP_NAME}</span>
        </div>

        {status === 'working' ? (
          <>
            <h1 className="login-title">Signing you in…</h1>
            <p className="login-muted">Hang tight while we verify your link.</p>
          </>
        ) : status === 'error' ? (
          <>
            <h1 className="login-title">Sign-in failed</h1>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Button className="ui-btn-block" onClick={() => navigate('/login', { state: { from: '/today' } })}>
              Try again
            </Button>
            <p className="login-footer">
              <Link to="/onboarding" className="ui-inline-link">
                Set up a new profile
              </Link>
              {' · '}
              <Link to="/" className="ui-inline-link">
                Home
              </Link>
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
