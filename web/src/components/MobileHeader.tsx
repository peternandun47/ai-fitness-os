import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { APP_NAME } from '../lib/brand';

export function MobileHeader({ title }: { title: string }) {
  return (
    <header className="mobile-header">
      <Link to="/today" className="mobile-header-brand" aria-label="Apex Today">
        <BrandLogo size={26} alt="" /> {APP_NAME}
      </Link>
      <p className="mobile-header-title">{title}</p>
    </header>
  );
}
