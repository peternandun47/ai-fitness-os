import { Link, useNavigate } from 'react-router-dom';
import { useAuthSession } from '../../lib/use-auth-session';
import { Button } from '../ui/Button';

type LandingAuthActionsProps = {
  onGetStarted: () => void;
  starting?: boolean;
};

export function LandingAuthActions({ onGetStarted, starting }: LandingAuthActionsProps) {
  const navigate = useNavigate();
  const { auth, ready, signedIn, logout } = useAuthSession();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (!ready) {
    return (
      <Button variant="primary" className="landing-nav-cta" disabled>
        …
      </Button>
    );
  }

  if (signedIn) {
    return (
      <>
        <Link to="/today" className="landing-nav-link landing-nav-link-action">
          Open app
        </Link>
        <button type="button" className="landing-nav-signout" onClick={() => void handleLogout()}>
          Sign out
        </button>
        <span className="landing-nav-account" title={auth?.loginEmail ?? undefined}>
          {auth?.loginEmail}
        </span>
      </>
    );
  }

  return (
    <>
      <Link
        to="/login"
        className="landing-nav-link landing-nav-link-action"
        state={{ from: '/today' }}
      >
        Sign in
      </Link>
      <Button variant="primary" className="landing-nav-cta" onClick={onGetStarted} disabled={starting}>
        {starting ? 'Starting…' : 'Get started'}
      </Button>
    </>
  );
}
