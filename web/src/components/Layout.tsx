import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState, type ComponentType } from 'react';
import { getSidebarCollapsed, setSidebarCollapsed } from '../lib/sidebar';
import { getStoredTheme, resolveTheme, setTheme, type Theme } from '../lib/theme';
import {
  IconToday,
  IconChat,
  IconFood,
  IconWorkout,
  IconRun,
  IconProgress,
  IconProfile,
  IconSettings,
  IconMoon,
  IconSun,
  IconSidebarCollapse,
  IconSidebarExpand,
} from './Icons';
import { BrandLogo } from './BrandLogo';
import { SidebarAuth } from './auth/SidebarAuth';
import { APP_NAME, APP_TAGLINE } from '../lib/brand';

type NavItem = {
  to: string;
  label: string;
  Icon: ComponentType;
  primary?: boolean;
};

const NAV_SECTIONS: Array<{ id: string; title: string; items: NavItem[] }> = [
  {
    id: 'daily',
    title: 'Daily',
    items: [
      { to: '/today', label: 'Today', Icon: IconToday },
      { to: '/chat', label: 'Coach', Icon: IconChat, primary: true },
    ],
  },
  {
    id: 'track',
    title: 'Track',
    items: [
      { to: '/food', label: 'Nutrition', Icon: IconFood },
      { to: '/workout', label: 'Training', Icon: IconWorkout },
      { to: '/running', label: 'Running', Icon: IconRun },
      { to: '/progress', label: 'Progress', Icon: IconProgress },
    ],
  },
  {
    id: 'you',
    title: 'You',
    items: [
      { to: '/profile', label: 'Profile', Icon: IconProfile },
      { to: '/settings', label: 'Settings', Icon: IconSettings },
    ],
  },
];

export default function Layout() {
  const location = useLocation();
  const [resolvedDark, setResolvedDark] = useState(resolveTheme(getStoredTheme()) === 'dark');
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(getSidebarCollapsed);
  const showCoachFab = location.pathname !== '/chat';
  const themeLabel = resolvedDark ? 'Light mode' : 'Dark mode';

  useEffect(() => {
    const onThemeChange = () => setResolvedDark(resolveTheme(getStoredTheme()) === 'dark');
    window.addEventListener('theme-change', onThemeChange);
    return () => window.removeEventListener('theme-change', onThemeChange);
  }, []);

  useEffect(() => {
    const onSidebarChange = () => setSidebarCollapsedState(getSidebarCollapsed());
    window.addEventListener('sidebar-change', onSidebarChange);
    return () => window.removeEventListener('sidebar-change', onSidebarChange);
  }, []);

  const toggleTheme = () => {
    const next: Theme = resolvedDark ? 'light' : 'dark';
    setTheme(next);
    setResolvedDark(next === 'dark');
  };

  const toggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsedState(next);
    setSidebarCollapsed(next);
  };

  return (
    <div className={`app-shell${sidebarCollapsed ? ' app-shell-sidebar-collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-top">
          <div className="sidebar-header">
            <Link to="/" className="sidebar-brand-link" title="Back to Apex home">
              <BrandLogo size={sidebarCollapsed ? 34 : 38} />
              <div className="sidebar-brand-text">
                <div className="sidebar-brand">{APP_NAME}</div>
                <div className="sidebar-tagline">{APP_TAGLINE}</div>
              </div>
            </Link>
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!sidebarCollapsed}
            >
              {sidebarCollapsed ? <IconSidebarExpand /> : <IconSidebarCollapse />}
              <span className="nav-tip sidebar-collapse-tip" role="tooltip">
                {sidebarCollapsed ? 'Expand' : 'Collapse'}
              </span>
            </button>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_SECTIONS.map((section) => (
            <div key={section.id} className="sidebar-nav-section">
              <p className="sidebar-nav-section-title">{section.title}</p>
              {section.items.map(({ to, label, Icon, primary }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/today'}
                  className={({ isActive }) =>
                    `nav-link${primary ? ' nav-link-primary' : ''}${isActive ? ' active' : ''}`
                  }
                >
                  <span className="nav-link-icon" aria-hidden>
                    <Icon />
                  </span>
                  <span className="nav-link-label">{label}</span>
                  <span className="nav-tip" role="tooltip">
                    {label}
                  </span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <SidebarAuth collapsed={sidebarCollapsed} />
          <button type="button" className="theme-toggle" onClick={toggleTheme}>
            <span className="nav-link-icon theme-toggle-icon" aria-hidden>
              {resolvedDark ? <IconSun /> : <IconMoon />}
            </span>
            <span className="theme-toggle-label">{themeLabel}</span>
            <span className="nav-tip" role="tooltip">
              {themeLabel}
            </span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <Outlet />
      </main>

      {showCoachFab && (
        <Link to="/chat" className="coach-fab" aria-label="Open coach">
          <IconChat />
          <span>Coach</span>
        </Link>
      )}
    </div>
  );
}
