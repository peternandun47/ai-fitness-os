import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function TodayCard({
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
  accent?: 'calories' | 'protein' | 'recovery' | 'strain' | 'coach' | 'neutral';
}) {
  return (
    <section className={`tod-card tod-card-${accent ?? 'neutral'} ${className}`.trim()}>
      <div className="tod-card-head">
        <h2 className="tod-card-title">{title}</h2>
        {action && actionLabel && (
          <Link to={action} state={actionState} className="tod-card-action">
            {actionLabel}
          </Link>
        )}
      </div>
      <div className="tod-card-body">{children}</div>
    </section>
  );
}
