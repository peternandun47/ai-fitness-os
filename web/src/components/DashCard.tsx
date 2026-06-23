import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function DashCard({
  title,
  action,
  actionLabel,
  actionState,
  children,
  className = '',
  accent,
}: {
  title: string;
  action?: string;
  actionLabel?: string;
  actionState?: unknown;
  children: ReactNode;
  className?: string;
  accent?: 'calories' | 'protein' | 'recovery' | 'strain' | 'neutral';
}) {
  return (
    <section className={`dash-card dash-accent-${accent ?? 'neutral'} ${className}`.trim()}>
      <div className="dash-card-head">
        <h2 className="dash-card-title">{title}</h2>
        {action && actionLabel && (
          <Link to={action} state={actionState} className="dash-card-action">{actionLabel}</Link>
        )}
      </div>
      <div className="dash-card-body">{children}</div>
    </section>
  );
}
