import { hyphenToUnderscore, underscoreToSpace } from '../../lib/string-utils';
import type { ReactNode } from 'react';

const VERDICT_LABELS: Record<string, string> = {
  push: 'Push',
  cap: 'Train smart',
  recover: 'Recover',
};

export function VerdictBadge({
  verdict,
  small = false,
}: {
  verdict: string;
  small?: boolean;
}) {
  const key = hyphenToUnderscore(verdict);
  const label = VERDICT_LABELS[key] ?? underscoreToSpace(verdict);
  return (
    <span className={`ui-verdict ui-verdict-${key}${small ? ' ui-verdict-sm' : ''}`}>
      {label}
    </span>
  );
}

export function HeroSurface({
  verdict,
  headline,
  headlineClassName,
  belowHeadline,
  children,
  className = '',
}: {
  verdict: string;
  headline?: string;
  headlineClassName?: string;
  belowHeadline?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const key = hyphenToUnderscore(verdict);
  return (
    <section className={`ui-hero-surface ui-hero-surface-${key} ${className}`.trim()}>
      <div className="ui-hero-ambient" aria-hidden />
      <div className="ui-hero-inner">
        {(headline != null || belowHeadline != null) && (
          <div className="ui-hero-copy">
            <VerdictBadge verdict={verdict} />
            {headline != null && (
              <h2 className={`ui-hero-headline${headlineClassName ? ` ${headlineClassName}` : ''}`}>{headline}</h2>
            )}
            {belowHeadline}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

export function RingDock({
  children,
  footer,
  className = '',
}: {
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ui-ring-dock ui-ring-dock-hero ${className}`.trim()}>
      <div className="ui-hero-right-col">
        <div className="ui-ring-grid ui-ring-grid-hero">{children}</div>
        {footer}
      </div>
    </div>
  );
}

export function RingCell({
  metric,
  stagger,
  children,
}: {
  metric: 'calories' | 'protein' | 'recovery' | 'strain';
  stagger: 0 | 1 | 2 | 3;
  children: ReactNode;
}) {
  return (
    <div className={`ui-ring-cell ui-ring-${metric} ui-ring-stagger-${stagger}`}>
      {children}
    </div>
  );
}
