import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';

const INTEGRATIONS = [
  {
    id: 'whoop',
    name: 'WHOOP',
    mark: 'W',
    description: 'Recovery, sleep, HRV, strain, and workouts sync into your daily verdict.',
    comingSoon: false,
  },
  {
    id: 'strava',
    name: 'Strava',
    mark: 'S',
    description: 'Runs and rides with pace, HR, elevation, plus a dedicated Running dashboard.',
    comingSoon: false,
  },
  {
    id: 'garmin',
    name: 'Garmin',
    mark: 'G',
    description: 'Training load, sleep, Body Battery, and heart rate from your Garmin watch.',
    comingSoon: true,
  },
  {
    id: 'apple',
    name: 'Apple Watch',
    mark: 'A',
    description: 'Workouts, sleep, HRV, and steps via Apple Health on iOS.',
    comingSoon: true,
  },
  {
    id: 'samsung',
    name: 'Samsung Health',
    mark: 'H',
    description: 'Steps, sleep, and workouts from Galaxy Watch on Android.',
    comingSoon: true,
  },
] as const;

export function IntegrationsStrip() {
  const { ref, visible } = useRevealOnScroll<HTMLElement>();

  return (
    <section
      id="integrations"
      className={`landing-section landing-section-band landing-reveal${visible ? ' landing-reveal-visible' : ''}`}
      ref={ref}
    >
      <header className="landing-section-head landing-section-head-center">
        <p className="landing-eyebrow">Integrations</p>
        <h2 className="landing-section-title">Connect once. Coach sees the full picture.</h2>
        <p className="landing-section-sub">
          WHOOP and Strava connect on web today. Garmin, Apple Watch, and Samsung Health are coming soon.
        </p>
      </header>

      <div className="landing-integrations">
        {INTEGRATIONS.map(({ id, name, mark, description, comingSoon }) => (
          <article
            key={id}
            className={`landing-integration-card landing-integration-${id}${comingSoon ? ' landing-integration-card-coming-soon' : ''}`}
            aria-disabled={comingSoon || undefined}
          >
            <div className="landing-integration-top">
              <div className={`landing-integration-logo landing-integration-logo-${id}`} aria-hidden>
                {mark}
              </div>
              <div className="landing-integration-head">
                <span className="landing-integration-name">{name}</span>
                {comingSoon ? (
                  <span className="landing-integration-badge landing-integration-badge-soon">Coming soon</span>
                ) : null}
              </div>
            </div>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
