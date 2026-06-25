import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';
import { StravaWordmark } from '../strava/StravaWordmark';
import { WhoopPuck } from '../whoop/WhoopPuck';

const INTEGRATIONS = [
  {
    id: 'whoop',
    name: 'WHOOP',
    wordmark: 'whoop' as const,
    description: 'Recovery, sleep, HRV, Strain, and workouts sync into your daily verdict.',
    attribution: 'Data by WHOOP',
    comingSoon: false,
  },
  {
    id: 'strava',
    name: 'Strava',
    wordmark: 'strava' as const,
    description: 'Runs and rides with pace, HR, elevation, plus a dedicated Running dashboard.',
    attribution: 'powered-by',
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

function IntegrationLogo({
  wordmark,
  mark,
}: {
  wordmark?: 'whoop' | 'strava';
  mark?: string;
}) {
  if (wordmark === 'whoop') return <WhoopPuck />;
  if (wordmark === 'strava') return <StravaWordmark />;
  return <>{mark}</>;
}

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
        {INTEGRATIONS.map((item) => {
          const { id, name, description, comingSoon } = item;
          const mark = 'mark' in item ? item.mark : undefined;
          const wordmark = 'wordmark' in item ? item.wordmark : undefined;
          const attribution = 'attribution' in item ? item.attribution : undefined;
          return (
          <article
            key={id}
            className={`landing-integration-card landing-integration-${id}${comingSoon ? ' landing-integration-card-coming-soon' : ''}`}
            aria-disabled={comingSoon || undefined}
          >
            <div className="landing-integration-top">
              <div
                className={`landing-integration-logo landing-integration-logo-${id}${wordmark === 'strava' ? ' landing-integration-logo-wordmark' : ''}`}
                aria-hidden={wordmark != null}
              >
                <IntegrationLogo wordmark={wordmark} mark={mark} />
              </div>
              <div className="landing-integration-head">
                <span className="landing-integration-name">{name}</span>
                {comingSoon ? (
                  <span className="landing-integration-badge landing-integration-badge-soon">Coming soon</span>
                ) : null}
              </div>
            </div>
            <p>{description}</p>
            {attribution === 'powered-by' ? (
              <p className="landing-integration-attribution landing-integration-attribution-strava">
                <span className="sr-only">Powered by Strava</span>
                <StravaWordmark height={14} />
              </p>
            ) : attribution ? (
              <p className="landing-integration-attribution">{attribution}</p>
            ) : null}
          </article>
          );
        })}
      </div>
    </section>
  );
}
