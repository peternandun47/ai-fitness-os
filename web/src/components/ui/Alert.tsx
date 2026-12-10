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
    <p role={tone === 'error' ? 'alert' : 'status'} className={`ui-alert ui-alert-${tone} alert alert-${tone} ${className}`.trim()}>
      {children}
    </p>
  );
}
