import type { ReactNode } from 'react';
import { ProgressRing } from '../ProgressRing';
import { StatTile } from '../StatTile';
import { DateRail } from './DateRail';

export type LoadHeroTone = 'rest' | 'active' | 'leg';

export function LoadHero({
  tone,
  date,
  isToday,
  onPrev,
  onNext,
  onToday,
  recovery,
  strain,
  stats,
  showDateRail = true,
}: {
  tone: LoadHeroTone;
  date: string;
  isToday?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  recovery?: number | null;
  strain?: number | null;
  stats: ReactNode;
  showDateRail?: boolean;
}) {
  const hasRings = recovery != null || strain != null;

  return (
    <section className={`trn-hero trn-hero-${tone}`}>
      <div className="trn-hero-top">
        {showDateRail && onPrev && onNext && onToday && (
          <DateRail
            date={date}
            isToday={isToday ?? false}
            onPrev={onPrev}
            onNext={onNext}
            onToday={onToday}
          />
        )}
        {hasRings && (
          <div className="trn-hero-rings">
            {recovery != null && (
              <ProgressRing
                label="Recovery"
                current={recovery}
                target={100}
                unit="%"
                color="var(--metric-recovery)"
                size="sm"
                centerMode="current"
              />
            )}
            {strain != null && (
              <ProgressRing
                label="Strain"
                current={strain}
                target={21}
                unit=""
                color="var(--metric-strain)"
                size="sm"
                centerMode="current"
              />
            )}
          </div>
        )}
      </div>
      <div className="trn-hero-stats">{stats}</div>
    </section>
  );
}

export function LoadStatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid stat-grid-4 trn-stat-grid">{children}</div>;
}

export { StatTile };
