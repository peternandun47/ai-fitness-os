import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';

const STEPS = [
  {
    n: '01',
    title: 'Connect wearables',
    copy: 'Link WHOOP and Strava in onboarding or Settings. Tokens stay encrypted on the server.',
  },
  {
    n: '02',
    title: 'Log meals & sessions',
    copy: 'Plain language food and workout logs. Wearables fill in what you forget.',
  },
  {
    n: '03',
    title: 'Coach adapts daily',
    copy: 'Today shows your rings, verdict, and brief. Chat when you want a second opinion.',
  },
];

export function HowItWorks() {
  const { ref, visible } = useRevealOnScroll<HTMLElement>();

  return (
    <section className={`landing-section landing-reveal${visible ? ' landing-reveal-visible' : ''}`} ref={ref}>
      <header className="landing-section-head">
        <p className="landing-eyebrow">How it works</p>
        <h2 className="landing-section-title">From data to decisions in three steps</h2>
      </header>

      <ol className="landing-steps">
        {STEPS.map((s) => (
          <li key={s.n} className="landing-step">
            <span className="landing-step-n">{s.n}</span>
            <div className="landing-step-body">
              <h3>{s.title}</h3>
              <p>{s.copy}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
