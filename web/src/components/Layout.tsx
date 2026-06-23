import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getStoredTheme, resolveTheme, setTheme, type Theme } from '../lib/theme';
import {
  IconToday, IconChat, IconFood, IconWorkout, IconProgress, IconProfile, IconSettings, IconMoon, IconSun,
} from './Icons';

const NAV = [
  { to: '/', label: 'Today', Icon: IconToday },
  { to: '/chat', label: 'Coach', Icon: IconChat },
  { to: '/food', label: 'Nutrition', Icon: IconFood },
  { to: '/workout', label: 'Training', Icon: IconWorkout },
  { to: '/progress', label: 'Progress', Icon: IconProgress },
  { to: '/profile', label: 'Profile', Icon: IconProfile },
  { to: '/settings', label: 'Settings', Icon: IconSettings },
];

export default function Layout() {
  const location = useLocation();
  const [resolvedDark, setResolvedDark] = useState(resolveTheme(getStoredTheme()) === 'dark');
  const showCoachFab = location.pathname !== '/chat';

  useEffect(() => {
    const onThemeChange = () => setResolvedDark(resolveTheme(getStoredTheme()) === 'dark');
    window.addEventListener('theme-change', onThemeChange);
    return () => window.removeEventListener('theme-change', onThemeChange);
  }, []);

  const toggleTheme = () => {
    const next: Theme = resolvedDark ? 'light' : 'dark';
    setTheme(next);
    setResolvedDark(next === 'dark');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand-mark">AF</div>
          <div>
            <div className="sidebar-brand">Fitness OS</div>
            <div className="sidebar-tagline">Daily briefing</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `nav-link${to === '/chat' ? ' nav-link-primary' : ''}${isActive ? ' active' : ''}`
              }
            >
              <Icon />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="theme-toggle" onClick={toggleTheme}>
            {resolvedDark ? <IconSun /> : <IconMoon />}
            <span>{resolvedDark ? 'Light mode' : 'Dark mode'}</span>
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
