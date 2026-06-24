import { APP_TAGLINE } from '../../lib/brand';
import { Button } from '../ui/Button';
import { HeroRotatingWord } from './HeroRotatingWord';
import { ProductShowcase } from './ProductShowcase';

export function LandingHero({
  onGetStarted,
  starting,
}: {
  onGetStarted: () => void;
  starting?: boolean;
}) {
  return (
    <section className="landing-hero">
      <div className="landing-hero-grid">
        <div className="landing-hero-copy">
          <p className="landing-hero-eyebrow landing-hero-stagger landing-hero-stagger-0">{APP_TAGLINE}</p>
          <h1 className="landing-hero-title landing-hero-stagger landing-hero-stagger-1">
            Your fitness{' '}
            <span className="landing-hero-title-accent">operating system</span>
          </h1>
          <p className="landing-hero-rotate-wrap landing-hero-stagger landing-hero-stagger-2">
            <HeroRotatingWord />
          </p>
          <p className="landing-hero-sub landing-hero-stagger landing-hero-stagger-3">
            Connect WHOOP and Strava, log meals and sessions, and get a daily cockpit that tells you
            what to train, eat, and recover, with a coach that knows your numbers.
          </p>
          <div className="landing-hero-ctas landing-hero-stagger landing-hero-stagger-4">
            <Button variant="primary" onClick={onGetStarted} disabled={starting}>
              {starting ? 'Starting…' : 'Get started'}
            </Button>
            <a href="#features" className="landing-hero-ghost">
              See features
            </a>
          </div>
        </div>
        <div className="landing-hero-showcase landing-hero-stagger landing-hero-stagger-3">
          <ProductShowcase />
        </div>
      </div>
    </section>
  );
}
