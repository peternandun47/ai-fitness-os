import { APP_NAME } from '../lib/brand';

const ICON_SRC = '/branding/apex-icon.png';

export function BrandLogo({
  size = 36,
  className = '',
  alt,
}: {
  size?: number;
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src={ICON_SRC}
      alt={alt ?? `${APP_NAME} logo`}
      className={`brand-logo ${className}`.trim()}
      style={{ width: size, height: size }}
      width={size}
      height={size}
      decoding="async"
    />
  );
}
