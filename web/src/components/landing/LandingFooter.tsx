import { Link, useNavigate } from 'react-router-dom';
import { APP_NAME, APP_TAGLINE } from '../../lib/brand';
import { useAuthSession } from '../../lib/use-auth-session';
import { BrandLogo } from '../BrandLogo';

export function LandingFooter({ onGetStarted }: { onGetStarted: () => void }) {
  const navigate = useNavigate();
  const { signedIn, logout } = useAuthSession();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <footer className="landing-footer">
      <div className="landing-footer-inner">
        <div className="landing-footer-brand">
          <BrandLogo size={28} />
          <div>
            <strong>{APP_NAME}</strong>
            <span>{APP_TAGLINE}</span>
          </div>
        </div>
        <nav className="landing-footer-links">
          <Link to="/privacy">Privacy</Link>
          {signedIn ? (
            <>
              <Link to="/today">Open app</Link>
              <button type="button" className="landing-footer-link-btn" onClick={() => void handleLogout()}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" state={{ from: '/today' }}>Sign in</Link>
              <button type="button" className="landing-footer-cta" onClick={onGetStarted}>
                Enter app
              </button>
            </>
          )}
        </nav>
      </div>
      <p className="landing-footer-note">Fitness guidance only. Not medical advice.</p>
    </footer>
  );
}
