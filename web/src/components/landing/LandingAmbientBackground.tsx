import { useEffect, useRef } from 'react';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function LandingAmbientBackground() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || prefersReducedMotion()) return;

    let raf = 0;
    let targetX = 0.5;
    let targetY = 0.5;
    let currentX = 0.5;
    let currentY = 0.5;
    let drift = 0;
    let active = 0;

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX / window.innerWidth;
      targetY = e.clientY / window.innerHeight;
      active = 1;
    };

    const onLeave = () => {
      active = 0;
    };

    const tick = () => {
      drift += 0.0045;
      const driftX = Math.sin(drift) * 0.04;
      const driftY = Math.cos(drift * 0.85) * 0.035;

      currentX += (targetX - currentX) * 0.07 + driftX * (1 - active);
      currentY += (targetY - currentY) * 0.07 + driftY * (1 - active);

      const boost = 0.72 + active * 0.28;
      root.style.setProperty('--pointer-x', String(currentX));
      root.style.setProperty('--pointer-y', String(currentY));
      root.style.setProperty('--pointer-boost', String(boost));
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={rootRef} className="landing-ambient-bg" aria-hidden>
      <div className="landing-ambient-mesh" />
      <div className="landing-ambient-grid" />
      <div className="landing-ambient-orb landing-ambient-orb-teal" />
      <div className="landing-ambient-orb landing-ambient-orb-emerald" />
      <div className="landing-ambient-orb landing-ambient-orb-strava" />
      <div className="landing-ambient-orb landing-ambient-orb-violet" />
      <div className="landing-ambient-cursor" />
    </div>
  );
}
