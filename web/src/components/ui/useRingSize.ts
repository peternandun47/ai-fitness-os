import { useEffect, useState } from 'react';

export type RingSize = 'sm' | 'hm' | 'md' | 'lg';

export function useRingSize(): RingSize {
  const [size, setSize] = useState<RingSize>(() =>
    typeof window === 'undefined' ? 'md' : pickSize(window.innerWidth, false)
  );

  useEffect(() => {
    const onResize = () => setSize(pickSize(window.innerWidth, false));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

/** Larger rings for Today hero dock — more legible at a glance. */
export function useHeroRingSize(): RingSize {
  const [size, setSize] = useState<RingSize>(() =>
    typeof window === 'undefined' ? 'md' : pickSize(window.innerWidth, true)
  );

  useEffect(() => {
    const onResize = () => setSize(pickSize(window.innerWidth, true));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

function pickSize(width: number, hero: boolean): RingSize {
  if (typeof width !== 'number' || width <= 0) return hero ? 'md' : 'md';
  if (hero) {
    if (width >= 1100) return 'lg';
    if (width >= 900) return 'md';
    if (width >= 768) return 'hm';
    return 'sm';
  }
  if (width >= 900) return 'md';
  if (width >= 768) return 'hm';
  return 'sm';
}
