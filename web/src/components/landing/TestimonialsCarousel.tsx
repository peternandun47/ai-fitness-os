import { useEffect, useRef, useState } from 'react';

type Testimonial = {
  id: string;
  quote: string;
  name: string;
  role: string;
};

const TESTIMONIALS: Testimonial[] = [
  {
    id: 'priya',
    quote:
      'I stopped guessing whether to train legs after a long run. Apex reads Strava and WHOOP together and told me to cap volume. Best call I made all month.',
    name: 'Priya K.',
    role: 'Hybrid athlete · WHOOP + Strava',
  },
  {
    id: 'james',
    quote:
      'I log meals in one sentence and the coach adjusts when I have a hard session planned. No more spreadsheet Sundays.',
    name: 'James M.',
    role: 'Powerlifter · 4× weekly',
  },
  {
    id: 'elena',
    quote:
      'Today is the only screen I open before coffee. Recovery, protein gap, and what to do about both, all in one place.',
    name: 'Elena R.',
    role: 'WHOOP member · office worker',
  },
  {
    id: 'marcus',
    quote:
      'Connected Strava once and running load finally sits next to gym sessions. Coach flagged overreach before my knees did.',
    name: 'Marcus T.',
    role: 'Marathon prep · Garmin',
  },
  {
    id: 'arjun',
    quote:
      'Indian food logging actually works. The coach knows dal from roti and does not invent calories like other apps.',
    name: 'Arjun S.',
    role: 'Diaspora athlete · Apple Watch',
  },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return reduced;
}

function TestimonialCard({ quote, name, role }: Omit<Testimonial, 'id'>) {
  return (
    <figure className="landing-testimonial-card">
      <blockquote className="landing-testimonial-quote">&ldquo;{quote}&rdquo;</blockquote>
      <figcaption className="landing-testimonial-meta">
        <cite className="landing-testimonial-name">{name}</cite>
        <span className="landing-testimonial-role">{role}</span>
      </figcaption>
    </figure>
  );
}

export function TestimonialsCarousel() {
  const reducedMotion = usePrefersReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const loop = [...TESTIMONIALS, ...TESTIMONIALS];

  return (
    <div className="landing-testimonials">
      <div className="landing-testimonials-head">
        <p className="landing-testimonials-label">From our athletes</p>
        {!reducedMotion ? (
          <p className="landing-testimonials-hint">Hover to pause</p>
        ) : null}
      </div>

      {reducedMotion ? (
        <div className="landing-testimonials-fade">
          <div
            ref={trackRef}
            className="landing-testimonials-track landing-testimonials-track-static"
            role="region"
            aria-roledescription="carousel"
            aria-label="Client testimonials"
            tabIndex={0}
          >
            {TESTIMONIALS.map((item) => (
              <TestimonialCard key={item.id} {...item} />
            ))}
          </div>
        </div>
      ) : (
        <div
          className="landing-testimonials-marquee"
          role="region"
          aria-roledescription="carousel"
          aria-label="Client testimonials"
        >
          <div className="landing-testimonials-marquee-track" aria-hidden={false}>
            {loop.map((item, index) => (
              <TestimonialCard key={`${item.id}-${index}`} {...item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
