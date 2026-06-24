import { useEffect, useState } from 'react';

const WORDS = ['train', 'fuel', 'recover'] as const;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function HeroRotatingWord() {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const interval = window.setInterval(() => {
      setVisible(false);
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % WORDS.length);
        setVisible(true);
      }, 280);
    }, 3200);

    return () => window.clearInterval(interval);
  }, []);

  const word = WORDS[index];

  return (
    <span className="landing-hero-rotate" aria-live="polite">
      <span className="landing-hero-rotate-label">Built to help you</span>{' '}
      <span className={`landing-hero-rotate-word landing-hero-rotate-${word}${visible ? ' landing-hero-rotate-visible' : ''}`}>
        {word}
      </span>
      <span className="landing-hero-rotate-label"> smarter.</span>
    </span>
  );
}
