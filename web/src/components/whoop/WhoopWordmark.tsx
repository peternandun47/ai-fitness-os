import { WHOOP_WORDMARK_MIN_PX, WHOOP_WORDMARK_SRC } from '../../lib/whoop-brand';

type WhoopWordmarkProps = {
  className?: string;
  height?: number;
};

export function WhoopWordmark({ className, height = 20 }: WhoopWordmarkProps) {
  const width = Math.max(WHOOP_WORDMARK_MIN_PX, Math.round(height * 3.8));

  return (
    <img
      src={WHOOP_WORDMARK_SRC}
      alt="WHOOP"
      className={`whoop-wordmark${className ? ` ${className}` : ''}`}
      height={height}
      width={width}
      decoding="async"
    />
  );
}
