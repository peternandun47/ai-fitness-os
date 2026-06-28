import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { NAV_SECTIONS } from '../lib/nav';
import { SidebarAuth } from './auth/SidebarAuth';
import { BrandLogo } from './BrandLogo';
import { IconClose, IconMoon, IconSun } from './Icons';
import { APP_NAME, APP_TAGLINE } from '../lib/brand';

export function MobileSideNav({
  open,
  onClose,
  resolvedDark,
  onToggleTheme,
}: {
  open: boolean;
  onClose: () => void;
  resolvedDark: boolean;
  onToggleTheme: () => void;
}) {
  const themeLabel = resolvedDark ? 'Light mode' : 'Dark mode';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <div className={`mobile-side-nav-root${open ? ' is-open' : ''}`} role="presentation">
      <button
        type="button"
        className="mobile-side-nav-backdrop"
        onClick={onClose}
        aria-label="Close navigation menu"
        tabIndex={open ? 0 : -1}
      />
      <aside
        className="mobile-side-nav-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        aria-hidden={!open}
      >
        <div className="mobile-side-nav-head">
          <Link to="/" className="mobile-side-nav-brand" onClick={onClose} title="Back to Apex home">
            <BrandLogo size={34} />
            <div>
              <div className="mobile-side-nav-brand-name">{APP_NAME}</div>
              <div className="mobile-side-nav-brand-tag">{APP_TAGLINE}</div>
            </div>
          </Link>
          <button type="button" className="mobile-side-nav-close" onClick={onClose} aria-label="Close menu">
            <IconClose />
          </button>
        </div>

        <nav className="mobile-side-nav-links" aria-label="Main navigation">
          {NAV_SECTIONS.map((section) => (
            <div key={section.id} className="mobile-side-nav-section">
              <p className="mobile-side-nav-section-title">{section.title}</p>
              {section.items.map(({ to, label, Icon, primary }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/today'}
                  className={({ isActive }) =>
                    `mobile-side-nav-link${primary ? ' mobile-side-nav-link-primary' : ''}${isActive ? ' active' : ''}`
                  }
                  onClick={onClose}
                >
                  <span className="mobile-side-nav-link-icon" aria-hidden>
                    <Icon />
                  </span>
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="mobile-side-nav-footer">
          <SidebarAuth collapsed={false} />
          <button type="button" className="mobile-side-nav-theme" onClick={onToggleTheme}>
            <span className="mobile-side-nav-link-icon" aria-hidden>
              {resolvedDark ? <IconSun /> : <IconMoon />}
            </span>
            <span>{themeLabel}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
