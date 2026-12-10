import { Link } from 'react-router-dom';
import type { ComponentPropsWithoutRef } from 'react';

type Accent = 'calories' | 'protein' | 'recovery' | 'strain' | 'coach' | 'neutral';

export function Panel({
  title,
  action,
  actionLabel,
  actionState,
  children,
  className = '',
  accent,
  ...props
}: {
  title: string;
  action?: string;
  actionLabel?: string;
  actionState?: unknown;
  className?: string;
  accent?: Accent;
} & ComponentPropsWithoutRef<'section'>) {
  const accentClass = accent && accent !== 'neutral' ? ` ui-panel-accent-${accent}` : '';
  return (
    <section {...props} className={`ui-panel${accentClass} ${className}`.trim()}>
      <div className="ui-panel-head">
        <h2 className="ui-panel-title">{title}</h2>
        {action && actionLabel && (
          <Link to={action} state={actionState} className="ui-panel-action">
            {actionLabel}
          </Link>
        )}
      </div>
      <div className="ui-panel-body">{children}</div>
    </section>
  );
}

/** @deprecated Use Panel */
export const Card = Panel;
