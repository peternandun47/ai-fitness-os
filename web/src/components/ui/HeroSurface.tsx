import { hyphenToUnderscore, underscoreToSpace } from '../../lib/string-utils';
import { useState, type ReactNode } from 'react';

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
  collapsibleHeadline = false,
}: {
  verdict: string;
  headline?: string;
  headlineClassName?: string;
  belowHeadline?: ReactNode;
  children: ReactNode;
  className?: string;
  /** On mobile only: headline starts collapsed; energy viz and rings stay visible. */
  collapsibleHeadline?: boolean;
}) {
  const [headlineOpen, setHeadlineOpen] = useState(false);
  const key = hyphenToUnderscore(verdict);
  const showHeadlineToggle = collapsibleHeadline && headline != null && headline.length > 0;

  return (
    <section className={`ui-hero-surface ui-hero-surface-${key} ${className}`.trim()}>
      <div className="ui-hero-ambient" aria-hidden />
      <div className="ui-hero-inner">
        {(headline != null || belowHeadline != null) && (
          <div className="ui-hero-copy">
            <div className="ui-hero-copy-top">
              <VerdictBadge verdict={verdict} />
              {showHeadlineToggle && (
                <button
                  type="button"
                  className="ui-hero-headline-toggle"
                  onClick={() => setHeadlineOpen((open) => !open)}
                  aria-expanded={headlineOpen}
                  aria-controls="ui-hero-headline"
                >
                  <span>Coach summary</span>
                  <span
                    className={`ui-hero-headline-chevron${headlineOpen ? ' is-open' : ''}`}
                    aria-hidden
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </button>
              )}
            </div>
            {headline != null && (
              <div
                id="ui-hero-headline"
                className={`ui-hero-headline-wrap${headlineOpen ? ' is-open' : ''}${collapsibleHeadline ? ' ui-hero-headline-wrap-collapsible' : ''}`}
              >
                <h2 className={`ui-hero-headline${headlineClassName ? ` ${headlineClassName}` : ''}`}>
                  {headline}
                </h2>
              </div>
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
