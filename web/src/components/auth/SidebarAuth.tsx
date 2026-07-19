import { Link, useNavigate } from 'react-router-dom';
import { useAuthSession } from '../../lib/use-auth-session';
import { IconLogIn, IconLogOut } from '../Icons';

function formatAccountLabel(email: string | null | undefined): string {
  if (!email) return 'Account';
  const at = email.indexOf('@');
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length <= 14) return email;
  return `${local.slice(0, 12)}…@${domain}`;
}

export function SidebarAuth({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  const { auth, ready, signedIn, logout } = useAuthSession();

  if (!ready) return null;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (signedIn) {
    return (
      <div className="sidebar-auth">
        {!collapsed ? (
          <p className="sidebar-auth-label" title={auth?.loginEmail ?? undefined}>
            {formatAccountLabel(auth?.loginEmail)}
          </p>
        ) : null}
        <button type="button" className="sidebar-auth-btn" onClick={() => void handleLogout()}>
          <span className="nav-link-icon sidebar-auth-icon" aria-hidden>
            <IconLogOut />
          </span>
          <span className="sidebar-auth-btn-label">Sign out</span>
          <span className="nav-tip" role="tooltip">
            Sign out
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="sidebar-auth">
      <Link to="/login" className="sidebar-auth-btn sidebar-auth-btn-link" state={{ from: '/today' }}>
        <span className="nav-link-icon sidebar-auth-icon" aria-hidden>
          <IconLogIn />
        </span>
        <span className="sidebar-auth-btn-label">Sign in</span>
        <span className="nav-tip" role="tooltip">
          Sign in
        </span>
      </Link>
    </div>
  );
}
