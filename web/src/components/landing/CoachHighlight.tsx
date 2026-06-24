import { IconActivity, IconChat, IconProgress } from '../Icons';
import { useRevealOnScroll } from '../../hooks/useRevealOnScroll';
import { Button } from '../ui/Button';
import { TestimonialsCarousel } from './TestimonialsCarousel';

const CHIPS = [
  {
    id: 'sync',
    icon: IconActivity,
    label: 'Live sync',
    hint: 'Wearables and logs as they land',
  },
  {
    id: 'math',
    icon: IconProgress,
    label: 'Honest math',
    hint: 'Macros and load computed first',
  },
  {
    id: 'brief',
    icon: IconChat,
    label: 'Fresh brief',
    hint: 'Updates when your day shifts',
  },
] as const;

export function CoachHighlight({ onGetStarted, starting }: { onGetStarted: () => void; starting?: boolean }) {
  const { ref, visible } = useRevealOnScroll<HTMLElement>();

  return (
    <section
      id="coach"
      className={`landing-coach-band landing-reveal${visible ? ' landing-reveal-visible' : ''}`}
      ref={ref}
    >
      <div className="landing-coach-inner">
        <p className="landing-eyebrow">Why even an AI coach</p>
        <p className="landing-coach-kicker">Real-time data · real-time decisions</p>

        <figure className="landing-coach-quote-card">
          <blockquote className="landing-coach-quote">
            &ldquo;You&apos;re 420 kcal and 82g protein from target with 78% recovery. Push upper today,
            but cap RPE on compounds if quads still feel yesterday&apos;s run.&rdquo;
          </blockquote>
        </figure>

        <div className="landing-coach-value">
          <p className="landing-coach-note">
            Great coaches build trust over seasons. Apex keeps today&apos;s picture current so your call
            matches <em>right now</em>, not last check-in.
          </p>
          <p className="landing-coach-note-foot">
            Complements judgment and rapport. Does not replace them.
          </p>

          <ul className="landing-coach-chips" aria-label="How Apex coaches">
            {CHIPS.map(({ id, icon: Icon, label, hint }, index) => (
              <li key={id} className={`landing-coach-chip landing-coach-chip-${id}`}>
                <span className="landing-coach-chip-index" aria-hidden>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="landing-coach-chip-icon" aria-hidden>
                  <Icon />
                </span>
                <div className="landing-coach-chip-copy">
                  <span className="landing-coach-chip-label">{label}</span>
                  <span className="landing-coach-chip-hint">{hint}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <TestimonialsCarousel />

      <div className="landing-coach-cta">
        <Button variant="primary" onClick={onGetStarted} disabled={starting}>
          {starting ? 'Starting…' : 'Enter Apex'}
        </Button>
      </div>
    </section>
  );
}
