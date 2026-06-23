import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  chips,
  actions,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  chips?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="trn-header">
      <div className="trn-header-main">
        <p className="trn-eyebrow">{eyebrow}</p>
        <h1 className="trn-title">{title}</h1>
        {subtitle && <p className="trn-subtitle">{subtitle}</p>}
        {chips && <div className="trn-chips">{chips}</div>}
      </div>
      {actions && <div className="trn-actions">{actions}</div>}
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
  return <span className={`trn-chip trn-chip-${tone}`}>{children}</span>;
}

export function HeaderLink({
  to,
  children,
  primary = false,
}: {
  to: string;
  children: ReactNode;
  primary?: boolean;
}) {
  return (
    <Link to={to} className={`trn-btn${primary ? ' trn-btn-primary' : ''}`}>
      {children}
    </Link>
  );
}
