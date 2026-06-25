import { useEffect } from 'react';
import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';
import { useTypewriter } from '../../hooks/useTypewriter';
import { ProgressRing } from '../ProgressRing';

const COACH_LINE =
  'Recovery is solid. Hit protein early and keep leg volume moderate today.';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const RING_FILL_MS = 4000;
const RING_STAGGER_MS = [550, 950, 1350, 1750] as const;

export function ProductShowcase() {
  const { ref, visible } = useRevealOnScroll<HTMLDivElement>(0.15);
  const { visible: typedHeadline, isTyping } = useTypewriter(COACH_LINE, visible);

  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;

    const card = root.querySelector<HTMLElement>('.landing-showcase-card');
    if (!card) return;

    const setTilt = (x: number, y: number) => {
      card.style.setProperty('--tilt-y', `${x * 10}deg`);
      card.style.setProperty('--tilt-x', `${y * -7}deg`);
    };

    const onMove = (e: MouseEvent) => {
      const rect = root.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      setTilt(px, py);
    };

    const onLeave = () => {
      card.style.setProperty('--tilt-y', '-5deg');
      card.style.setProperty('--tilt-x', '3deg');
    };

    root.addEventListener('mousemove', onMove);
    root.addEventListener('mouseleave', onLeave);

    return () => {
      root.removeEventListener('mousemove', onMove);
      root.removeEventListener('mouseleave', onLeave);
    };
  }, [ref]);

  return (
    <div className="landing-showcase" ref={ref} aria-hidden>
      <div className="landing-showcase-orbit landing-showcase-orbit-a" />
      <div className="landing-showcase-orbit landing-showcase-orbit-b" />
      <div className="landing-showcase-glow" />
      <article className={`landing-showcase-card${visible ? ' landing-showcase-card-visible' : ''}`}>
        <div className="landing-showcase-top">
          <span className="landing-showcase-verdict">Push day</span>
          <span className="landing-showcase-sync">
            <span className="landing-showcase-live" aria-hidden />
            Data by WHOOP · Compatible with Strava
          </span>
        </div>

        <p className="landing-showcase-headline">
          {typedHeadline}
          {isTyping ? <span className="landing-showcase-cursor" aria-hidden /> : null}
        </p>

        <div className="landing-showcase-rings">
          <ProgressRing
            label="Calories"
            current={980}
            target={2400}
            unit=""
            color="var(--metric-calories)"
            size="sm"
            centerMode="remaining"
            variant="hero"
            className="landing-showcase-ring landing-showcase-ring-0"
            active={visible}
            fillDurationMs={RING_FILL_MS}
            fillDelayMs={RING_STAGGER_MS[0]}
            countUp
          />
          <ProgressRing
            label="Protein"
            current={98}
            target={180}
            unit="g"
            color="var(--metric-protein)"
            size="sm"
            centerMode="remaining"
            variant="hero"
            className="landing-showcase-ring landing-showcase-ring-1"
            active={visible}
            fillDurationMs={RING_FILL_MS}
            fillDelayMs={RING_STAGGER_MS[1]}
            countUp
          />
          <ProgressRing
            label="Recovery"
            current={78}
            target={100}
            unit="%"
            color="var(--metric-recovery)"
            size="sm"
            centerMode="current"
            variant="hero"
            className="landing-showcase-ring landing-showcase-ring-2"
            active={visible}
            fillDurationMs={RING_FILL_MS}
            fillDelayMs={RING_STAGGER_MS[2]}
            countUp
          />
          <ProgressRing
            label="Strain"
            current={11.2}
            target={21}
            unit=""
            color="var(--metric-strain)"
            size="sm"
            centerMode="current"
            variant="hero"
            className="landing-showcase-ring landing-showcase-ring-3"
            active={visible}
            fillDurationMs={RING_FILL_MS}
            fillDelayMs={RING_STAGGER_MS[3]}
            countUp
          />
        </div>

        <div className="landing-showcase-foot">
          <span>1,420 kcal left</span>
          <span>82g protein left</span>
        </div>
      </article>
    </div>
  );
}
