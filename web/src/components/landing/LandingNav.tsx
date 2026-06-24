import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { APP_NAME } from '../../lib/brand';
import { getStoredTheme, resolveTheme, setTheme, type Theme } from '../../lib/theme';
import { BrandLogo } from '../BrandLogo';
import { IconMoon, IconSun } from '../Icons';
import { Button } from '../ui/Button';

const SECTION_LINKS = [
  { id: 'features', label: 'Features', href: '#features' },
  { id: 'integrations', label: 'Integrations', href: '#integrations' },
  { id: 'coach', label: 'Why AI coach', href: '#coach' },
] as const;

export function LandingNav({ onGetStarted, starting }: { onGetStarted: () => void; starting?: boolean }) {
  const [resolvedDark, setResolvedDark] = useState(resolveTheme(getStoredTheme()) === 'dark');
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onThemeChange = () => setResolvedDark(resolveTheme(getStoredTheme()) === 'dark');
    window.addEventListener('theme-change', onThemeChange);
    return () => window.removeEventListener('theme-change', onThemeChange);
  }, []);

  useEffect(() => {
    const sections = SECTION_LINKS.map(({ id }) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (!sections.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-42% 0px -48% 0px', threshold: [0.12, 0.35, 0.55] }
    );

    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    const next: Theme = resolvedDark ? 'light' : 'dark';
    setTheme(next);
    setResolvedDark(next === 'dark');
  };

  return (
    <header className={`landing-nav${scrolled ? ' landing-nav-scrolled' : ''}`}>
      <div className="landing-nav-shell">
        <div className="landing-nav-inner">
          <Link to="/" className="landing-brand" aria-label={`${APP_NAME} home`}>
            <BrandLogo size={30} />
            <span className="landing-brand-name">{APP_NAME}</span>
          </Link>

          <nav className="landing-nav-links" aria-label="Landing sections">
            {SECTION_LINKS.map(({ id, label, href }) => (
              <a
                key={id}
                href={href}
                className={`landing-nav-link${activeSection === id ? ' landing-nav-link-active' : ''}`}
              >
                {label}
              </a>
            ))}
            <Link
              to="/privacy"
              className="landing-nav-link landing-nav-link-muted"
            >
              Privacy
            </Link>
          </nav>

          <div className="landing-nav-actions">
            <button type="button" className="landing-theme-btn" onClick={toggleTheme} aria-label="Toggle theme">
              {resolvedDark ? <IconSun /> : <IconMoon />}
            </button>
            <Button variant="primary" className="landing-nav-cta" onClick={onGetStarted} disabled={starting}>
              {starting ? 'Starting…' : 'Get started'}
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
