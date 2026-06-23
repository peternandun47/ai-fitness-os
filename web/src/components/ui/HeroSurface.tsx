import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

const VERDICT_LABELS: Record<string, string> = {
  allowed: 'Clear to train',
  allowed_with_limits: 'Train with limits',
  blocked: 'Activity blocked',
  rest_only: 'Rest only',
};

export function VerdictBadge({
  verdict,
  small = false,
}: {
  verdict: string;
  small?: boolean;
}) {
  const key = verdict.replace(/-/g, '_');
  const label = VERDICT_LABELS[key] ?? verdict.replace(/_/g, ' ');
  return (
    <span className={`ui-verdict ui-verdict-${key}${small ? ' ui-verdict-sm' : ''}`}>
      {label}
    </span>
  );
}

export function HeroSurface({
  verdict,
  headline,
  belowHeadline,
  children,
  className = '',
}: {
  verdict: string;
  headline?: string;
  belowHeadline?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const key = verdict.replace(/-/g, '_');
  return (
    <section className={`ui-hero-surface ui-hero-surface-${key} ${className}`.trim()}>
      <div className="ui-hero-ambient" aria-hidden />
      <div className="ui-hero-inner">
        {(headline != null || belowHeadline != null) && (
          <div className="ui-hero-copy">
            <VerdictBadge verdict={verdict} />
            {headline != null && <h2 className="ui-hero-headline">{headline}</h2>}
            {belowHeadline}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

export function RingDock({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`ui-ring-dock ${className}`.trim()}>
      <div className="ui-ring-grid ui-ring-grid-hero">{children}</div>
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
