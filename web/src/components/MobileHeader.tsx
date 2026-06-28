import { useLocation } from 'react-router-dom';
import { IconMenu } from './Icons';

export function MobileHeader({
  title,
  onOpenNav,
  hiddenOnToday = false,
}: {
  title: string;
  onOpenNav: () => void;
  hiddenOnToday?: boolean;
}) {
  const { pathname } = useLocation();
  if (hiddenOnToday && pathname === '/today') return null;

  return (
    <header className="mobile-header">
      <button
        type="button"
        className="mobile-header-menu"
        onClick={onOpenNav}
        aria-label="Open navigation menu"
      >
        <IconMenu />
      </button>
      <p className="mobile-header-title">{title}</p>
    </header>
  );
}
