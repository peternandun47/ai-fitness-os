import { WHOOP_PUCK_MIN_PX, WHOOP_PUCK_SRC } from '../../lib/whoop-brand';

type WhoopPuckProps = {
  className?: string;
  size?: number;
};

export function WhoopPuck({ className, size = WHOOP_PUCK_MIN_PX }: WhoopPuckProps) {
  return (
    <img
      src={WHOOP_PUCK_SRC}
      alt=""
      className={`whoop-puck${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      decoding="async"
    />
  );
}
