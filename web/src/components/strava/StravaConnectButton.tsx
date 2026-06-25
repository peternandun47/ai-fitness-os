import { STRAVA_CONNECT_BUTTON_HEIGHT_PX, STRAVA_CONNECT_BUTTON_SRC } from '../../lib/strava-brand';

type StravaConnectButtonProps = {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  size?: 'md' | 'sm';
};

export function StravaConnectButton({
  onClick,
  disabled,
  className,
  size = 'md',
}: StravaConnectButtonProps) {
  const height = size === 'sm' ? 36 : STRAVA_CONNECT_BUTTON_HEIGHT_PX;

  return (
    <button
      type="button"
      className={`strava-connect-btn strava-connect-btn-${size}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label="Connect with Strava"
    >
      <img
        src={STRAVA_CONNECT_BUTTON_SRC}
        alt=""
        className="strava-connect-btn-img"
        height={height}
        width={Math.round(height * (237 / 48))}
        decoding="async"
      />
    </button>
  );
}
