import type { ReactNode } from 'react';

export function MetricPill({
  children,
  tone = 'neutral',
  size = 'sm',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'strain' | 'recovery' | 'strength';
  size?: 'sm' | 'md';
}) {
  return (
    <span className={`trn-pill trn-pill-${tone} trn-pill-${size}`}>
      {children}
    </span>
  );
}
