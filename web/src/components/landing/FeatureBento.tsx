import { IconChat, IconFood, IconRecovery, IconWorkout } from '../Icons';
import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';

const FEATURES = [
  {
    id: 'train',
    icon: IconWorkout,
    title: 'Train',
    copy: 'Log lifts and sessions. WHOOP strain and Strava runs fold into one load picture, without duplicate dashboards.',
    accent: 'strain',
  },
  {
    id: 'fuel',
    icon: IconFood,
    title: 'Fuel',
    copy: 'Macro targets that adapt to leg day and recovery. Log meals in plain language. No spreadsheet math.',
    accent: 'calories',
  },
  {
    id: 'recover',
    icon: IconRecovery,
    title: 'Recover',
    copy: 'Recovery bands, sleep, and HRV from WHOOP drive daily verdicts: push, cap, or rest.',
    accent: 'recovery',
  },
] as const;

export function FeatureBento() {
  const { ref, visible } = useRevealOnScroll<HTMLElement>();

  return (
    <section id="features" className={`landing-section landing-reveal${visible ? ' landing-reveal-visible' : ''}`} ref={ref}>
      <header className="landing-section-head">
        <p className="landing-eyebrow">Three pillars</p>
        <h2 className="landing-section-title">Train · Fuel · Recover</h2>
        <p className="landing-section-sub">
          Everything on Today is built around the decisions you make each morning, not vanity charts.
        </p>
      </header>

      <div className="landing-bento">
        <div className="landing-bento-pillars">
          {FEATURES.map(({ id, icon: Icon, title, copy, accent }) => (
            <article
              key={id}
              className={`landing-bento-card landing-bento-pillar landing-bento-${accent}`}
            >
              <div className="landing-bento-icon" aria-hidden>
                <Icon />
              </div>
              <h3 className="landing-bento-title">{title}</h3>
              <p className="landing-bento-copy">{copy}</p>
            </article>
          ))}
        </div>
        <article className="landing-bento-card landing-bento-coach">
          <div className="landing-bento-icon" aria-hidden>
            <IconChat />
          </div>
          <h3 className="landing-bento-title">Coach</h3>
          <p className="landing-bento-copy">
            Ask anything. Context comes from your ledger, like macros, strain, soreness, and injuries. Not guesses.
          </p>
        </article>
      </div>
    </section>
  );
}
