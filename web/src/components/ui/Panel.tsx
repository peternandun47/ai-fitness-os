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
  headingLevel = 2,
  ...props
}: {
  title: string;
  action?: string;
  actionLabel?: string;
  actionState?: unknown;
  className?: string;
  accent?: Accent;
  headingLevel?: 2 | 3;
} & ComponentPropsWithoutRef<'section'>) {
  const accentClass = accent && accent !== 'neutral' ? ` ui-panel-accent-${accent}` : '';
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <section {...props} className={`ui-panel${accentClass} ${className}`.trim()}>
      <div className="ui-panel-head">
        <Heading className="ui-panel-title">{title}</Heading>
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
