import type { ReactNode } from 'react';
import { ProgressRing } from '../ProgressRing';
import { RingCell } from '../ui/HeroSurface';
import { useRingSize } from '../ui/useRingSize';
import { StatTile } from '../StatTile';
import { DateRail } from './DateRail';

export type LoadHeroTone = 'rest' | 'active' | 'leg';

const TONE_HEADLINE: Record<LoadHeroTone, string> = {
  rest: 'Rest day. Recovery focus',
  active: 'Training day. Load on track',
  leg: 'Leg day. High systemic load',
};

function LoadHeroRings({
  recovery,
  strain,
  ringSize,
  compact,
}: {
  recovery?: number | null;
  strain?: number | null;
  ringSize: 'xs' | 'sm' | 'hm' | 'md' | 'lg';
  compact?: boolean;
}) {
  const hasRings = recovery != null || strain != null;
  if (!hasRings) return null;

  return (
    <div className={`trn-load-hero-rings${compact ? ' trn-load-hero-rings-compact' : ''}`}>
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
  );
}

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
  compact = false,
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
  compact?: boolean;
}) {
  const dynamicRingSize = useRingSize();
  const ringSize = compact ? 'sm' : dynamicRingSize;

  if (compact) {
    const displayHeadline = headline ?? TONE_HEADLINE[tone];
    return (
      <section className={`trn-load-hero trn-load-hero-${tone} trn-load-hero-compact`}>
        <div className="trn-load-hero-ambient" aria-hidden />
        <div className="trn-load-hero-glow" aria-hidden />
        <div className="trn-load-hero-compact-inner">
          <p className="trn-load-hero-compact-headline">{displayHeadline}</p>
          <div className="trn-load-hero-compact-row">
            <LoadHeroRings recovery={recovery} strain={strain} ringSize={ringSize} compact />
            <div className="trn-load-hero-stats trn-load-hero-stats-compact">{stats}</div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={`trn-load-hero trn-load-hero-${tone}`}>
      <div className="trn-load-hero-ambient" aria-hidden />
      <div className="trn-load-hero-glow" aria-hidden />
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

        <LoadHeroRings recovery={recovery} strain={strain} ringSize={ringSize} />
      </div>

      <div className="trn-load-hero-stats">{stats}</div>
    </section>
  );
}

export function LoadStatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid stat-grid-4 trn-stat-grid">{children}</div>;
}

export { StatTile };
