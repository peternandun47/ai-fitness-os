import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CoachHighlight } from '../components/landing/CoachHighlight';
import { FeatureBento } from '../components/landing/FeatureBento';
import { HowItWorks } from '../components/landing/HowItWorks';
import { IntegrationsStrip } from '../components/landing/IntegrationsStrip';
import { LandingAmbientBackground } from '../components/landing/LandingAmbientBackground';
import { LandingFooter } from '../components/landing/LandingFooter';
import { LandingHero } from '../components/landing/LandingHero';
import { LandingNav } from '../components/landing/LandingNav';
import { enterApp } from '../lib/enter-app';

function updateHoverSurface(e: MouseEvent<HTMLElement>) {
  const showcase = (e.target as HTMLElement).closest('.landing-showcase') as HTMLElement | null;
  if (showcase) {
    const rect = showcase.getBoundingClientRect();
    showcase.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    showcase.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  }

  const surface = (e.target as HTMLElement).closest(
    '.landing-bento-card, .landing-integration-card, .landing-step, .landing-showcase-card, .landing-testimonial-card'
  ) as HTMLElement | null;
  if (!surface) return;
  const rect = surface.getBoundingClientRect();
  surface.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  surface.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);

  const handleGetStarted = async () => {
    if (starting) return;
    setStarting(true);
    try {
      await enterApp(navigate);
    } catch (e) {
      console.error(e);
      setStarting(false);
    }
  };

  return (
    <div className="landing-page landing-ambient">
      <LandingAmbientBackground />
      <LandingNav onGetStarted={() => void handleGetStarted()} starting={starting} />
      <main onMouseMove={updateHoverSurface}>
        <LandingHero onGetStarted={() => void handleGetStarted()} starting={starting} />
        <FeatureBento />
        <IntegrationsStrip />
        <HowItWorks />
        <CoachHighlight onGetStarted={() => void handleGetStarted()} starting={starting} />
      </main>
      <LandingFooter onGetStarted={() => void handleGetStarted()} />
    </div>
  );
}
