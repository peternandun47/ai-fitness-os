import type { ReactNode } from 'react';

export function TodayOverviewDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="tod-overview-details">
      <summary>{label}<span aria-hidden /></summary>
      <div className="tod-overview-detail-body">{children}</div>
    </details>
  );
}
