import { STRAVA_WORDMARK_SRC } from '../../lib/strava-brand';

type StravaWordmarkProps = {
  className?: string;
  height?: number;
};

export function StravaWordmark({ className, height = 18 }: StravaWordmarkProps) {
  return (
    <img
      src={STRAVA_WORDMARK_SRC}
      alt="Strava"
      className={`strava-wordmark${className ? ` ${className}` : ''}`}
      height={height}
      width={Math.round(height * 4.2)}
      decoding="async"
    />
  );
}
