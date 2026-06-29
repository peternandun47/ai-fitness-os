import { APP_HERO_LEAD, APP_HERO_SUB, APP_TAGLINE } from '../../lib/brand';
import { Button } from '../ui/Button';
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
            Reach your{' '}
            <span className="landing-hero-title-accent">apex</span>.
          </h1>
          <p className="landing-hero-lead landing-hero-stagger landing-hero-stagger-2">{APP_HERO_LEAD}</p>
          <p className="landing-hero-sub landing-hero-stagger landing-hero-stagger-3">{APP_HERO_SUB}</p>
          <div className="landing-hero-ctas landing-hero-stagger landing-hero-stagger-5">
            <Button variant="primary" onClick={onGetStarted} disabled={starting}>
              {starting ? 'Starting…' : 'Get started'}
            </Button>
            <a href="#features" className="landing-hero-ghost">
              See features
            </a>
          </div>
        </div>
        <div className="landing-hero-showcase landing-hero-stagger landing-hero-stagger-4">
          <ProductShowcase />
        </div>
      </div>
    </section>
  );
}
