import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { BrandLogo } from '../components/BrandLogo';
import { APP_NAME } from '../lib/brand';
import { api, ensureAuth, isOnboardingComplete } from '../lib/api';
import { useAuthSession } from '../lib/use-auth-session';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/today';
  const { auth, signedIn, logout } = useAuthSession();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [continueLoading, setContinueLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void Promise.all([ensureAuth(), api.getAuthProviders()])
      .then(([, providers]) => setGoogleEnabled(providers.google))
      .catch((e) => setError(String(e)))
      .finally(() => setBooting(false));
  }, []);

  const goToApp = async () => {
    if (continueLoading) return;
    setContinueLoading(true);
    setError('');
    try {
      await ensureAuth();
      const complete = await isOnboardingComplete();
      if (!complete) {
        navigate('/onboarding', { replace: true });
        return;
      }
      navigate(redirectTo === '/onboarding' ? '/today' : redirectTo, { replace: true });
    } catch (err) {
      setError(String(err));
      setContinueLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setDevLink(null);
    setLoading(true);

    try {
      await ensureAuth();
      const result = await api.requestMagicLink(email.trim());
      setSent(true);
      if (result.devLink) setDevLink(result.devLink);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleLoading) return;
    setError('');
    setGoogleLoading(true);
    try {
      await ensureAuth();
      window.location.href = api.googleSignInUrl('/auth/callback');
    } catch (err) {
      setError(String(err));
      setGoogleLoading(false);
    }
  };

  return (
    <div className="login-page hero-page-ambient">
      <div className="login-card">
        <Link to="/" className="login-brand" aria-label={`${APP_NAME} home`}>
          <BrandLogo size={40} />
          <span>{APP_NAME}</span>
        </Link>

        <h1 className="login-title">Sign in</h1>
        {signedIn ? (
          <div className="login-signed-in">
            <Alert tone="success">
              Signed in as <strong>{auth?.loginEmail}</strong>
            </Alert>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Button className="ui-btn-block" onClick={() => void goToApp()} disabled={continueLoading}>
              {continueLoading ? 'Opening…' : 'Continue to app'}
            </Button>
            <Button
              className="ui-btn-block"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              Sign out
            </Button>
          </div>
        ) : (
          <>
            <p className="login-subtitle">
              Use Google or email to restore your account on this device. Progress on a guest session here is kept when you link a new email.
            </p>

            {booting ? (
              <p className="login-muted">Preparing session…</p>
            ) : sent ? (
              <div className="login-sent">
                <Alert tone="success">
                  Check your inbox for a sign-in link. It expires in about 15 minutes.
                </Alert>
                {devLink ? (
                  <div className="login-dev-link">
                    <p className="login-muted">Development — open the link directly:</p>
                    <a href={devLink} className="ui-inline-link login-dev-link-url">
                      {devLink}
                    </a>
                  </div>
                ) : null}
                <Button className="ui-btn-block" onClick={() => void goToApp()} disabled={continueLoading}>
                  {continueLoading ? 'Opening…' : 'Back to app'}
                </Button>
              </div>
            ) : (
              <>
                {error ? <Alert tone="error">{error}</Alert> : null}

                {googleEnabled ? (
                  <>
                    <button
                      type="button"
                      className="login-google-btn"
                      onClick={() => void handleGoogleSignIn()}
                      disabled={googleLoading || loading}
                    >
                      <span className="login-google-icon" aria-hidden="true">G</span>
                      {googleLoading ? 'Redirecting…' : 'Continue with Google'}
                    </button>
                    <div className="login-divider">
                      <span>or</span>
                    </div>
                  </>
                ) : null}

                <form className="login-form" onSubmit={(e) => void handleSubmit(e)}>
                  <label className="login-label">
                    Email
                    <input
                      type="email"
                      className="login-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                      disabled={loading || googleLoading}
                    />
                  </label>
                  <Button
                    type="submit"
                    className="ui-btn-block"
                    disabled={loading || googleLoading || !email.trim()}
                  >
                    {loading ? 'Sending…' : 'Send magic link'}
                  </Button>
                </form>
              </>
            )}
          </>
        )}

        <p className="login-footer">
          <Link to="/onboarding" className="ui-inline-link">
            Set up a new profile instead
          </Link>
          {' · '}
          <Link to="/" className="ui-inline-link">
            Home
          </Link>
        </p>
      </div>
    </div>
  );
}
