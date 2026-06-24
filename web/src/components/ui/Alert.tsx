import type { ReactNode } from 'react';

type AlertTone = 'success' | 'error' | 'info';

export function Alert({
  tone = 'info',
  children,
  className = '',
}: {
  tone?: AlertTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={`ui-alert ui-alert-${tone} alert alert-${tone === 'error' ? 'error' : tone === 'success' ? 'success' : 'info'} ${className}`.trim()}>
      {children}
    </p>
  );
}
