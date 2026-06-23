import type { ReactNode } from 'react';
import { ProgressRing } from '../ProgressRing';
import { RingCell } from '../ui/HeroSurface';
import { useRingSize } from '../ui/useRingSize';
import { StatTile } from '../StatTile';
import { DateRail } from './DateRail';

export type LoadHeroTone = 'rest' | 'active' | 'leg';

const TONE_HEADLINE: Record<LoadHeroTone, string> = {
  rest: 'Rest day — recovery focus',
  active: 'Training day — load on track',
  leg: 'Leg day — high systemic load',
};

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
  headline,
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
  headline?: string;
}) {
  const ringSize = useRingSize();
  const hasRings = recovery != null || strain != null;

  return (
    <section className={`trn-load-hero trn-load-hero-${tone}`}>
      <div className="trn-load-hero-ambient" aria-hidden />
      <div className="trn-load-hero-inner">
        <div className="trn-load-hero-copy">
          <p className="trn-load-hero-eyebrow">{isToday ? 'Today' : 'Load'}</p>
          <h2 className="trn-load-hero-headline">{headline ?? TONE_HEADLINE[tone]}</h2>
          {showDateRail && onPrev && onNext && onToday && (
            <DateRail
              date={date}
              isToday={isToday ?? false}
              onPrev={onPrev}
              onNext={onNext}
              onToday={onToday}
            />
          )}
        </div>

        {hasRings && (
          <div className="trn-load-hero-rings">
            {recovery != null && (
              <RingCell metric="recovery" stagger={0}>
                <ProgressRing
                  label="Recovery"
                  current={recovery}
                  target={100}
                  unit="%"
                  color="var(--metric-recovery)"
                  size={ringSize}
                  centerMode="current"
                />
              </RingCell>
            )}
            {strain != null && (
              <RingCell metric="strain" stagger={1}>
                <ProgressRing
                  label="Strain"
                  current={strain}
                  target={21}
                  unit=""
                  color="var(--metric-strain)"
                  size={ringSize}
                  centerMode="current"
                />
              </RingCell>
            )}
          </div>
        )}
      </div>

      <div className="trn-load-hero-stats">{stats}</div>
    </section>
  );
}

export function LoadStatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid stat-grid-4 trn-stat-grid">{children}</div>;
}

export { StatTile };
