import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  chips,
  actions,
  className = '',
}: {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  chips?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`ui-header ${className}`.trim()}>
      <div className="ui-header-main">
        <p className="ui-eyebrow">{eyebrow}</p>
        <h1 className="ui-title">{title}</h1>
        {subtitle && <p className="ui-subtitle">{subtitle}</p>}
        {chips && <div className="ui-chips">{chips}</div>}
      </div>
      {actions && <div className="ui-actions">{actions}</div>}
    </header>
  );
}

export function MetaChip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'leg' | 'good' | 'moderate' | 'poor' | 'sync';
}) {
  return <span className={`ui-chip ui-chip-${tone}`}>{children}</span>;
}

export function HeaderLink({
  to,
  children,
  primary = false,
  className = '',
}: {
  to: string;
  children: ReactNode;
  primary?: boolean;
  className?: string;
}) {
  return (
    <Link to={to} className={`ui-btn${primary ? ' ui-btn-primary' : ''} ${className}`.trim()}>
      {children}
    </Link>
  );
}
