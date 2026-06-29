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
        <p className="landing-eyebrow">Built for decision days</p>
        <p className="landing-coach-kicker">Fresh numbers. Clear calls.</p>

        <figure className="landing-coach-quote-card">
          <blockquote className="landing-coach-quote">
            &ldquo;You&apos;re 420 kcal and 82g protein from target with 78% recovery. Push upper today,
            but ease off compounds if quads still feel yesterday&apos;s run.&rdquo;
          </blockquote>
        </figure>

        <div className="landing-coach-value">
          <p className="landing-coach-note">
            Great coaches earn trust over seasons. Apex keeps today current so your call matches{' '}
            <em>right now</em>, not your last check-in.
          </p>
          <p className="landing-coach-note-foot">
            Supports your judgment. Does not replace a real relationship.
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
