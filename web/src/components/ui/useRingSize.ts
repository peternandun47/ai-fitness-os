import { useEffect, useState } from 'react';

export type RingSize = 'xs' | 'sm' | 'hm' | 'md' | 'lg';

export function useRingSize(): RingSize {
  const [size, setSize] = useState<RingSize>(() =>
    typeof window === 'undefined' ? 'md' : pickSize(window.innerWidth)
  );

  useEffect(() => {
    const onResize = () => setSize(pickSize(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

/** Larger rings for Today hero dock — more legible at a glance. */
export function useHeroRingSize(): RingSize {
  return useHeroRingDimensions().size;
}

export type HeroRingDimensions = { size: RingSize; diameter: number };

/** Hero dock ring size + pixel diameter (fluid on narrow viewports). */
export function useHeroRingDimensions(): HeroRingDimensions {
  const [dims, setDims] = useState<HeroRingDimensions>(() =>
    typeof window === 'undefined'
      ? { size: 'md', diameter: SIZE_MAP.md }
      : pickHeroDimensions(window.innerWidth)
  );

  useEffect(() => {
    const onResize = () => setDims(pickHeroDimensions(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return dims;
}

const SIZE_MAP = {
  xs: 48,
  sm: 72,
  hm: 84,
  md: 96,
  lg: 112,
} as const satisfies Record<RingSize, number>;

function pickHeroDimensions(width: number): HeroRingDimensions {
  if (typeof width !== 'number' || width <= 0) {
    return { size: 'md', diameter: SIZE_MAP.md };
  }
  if (width >= 1100) return { size: 'lg', diameter: SIZE_MAP.lg };
  if (width >= 900) return { size: 'md', diameter: SIZE_MAP.md };
  if (width >= 768) return { size: 'hm', diameter: SIZE_MAP.hm };

  const pagePad = 18;
  const dockPad = 12;
  const gaps = 8;
  const cell = (width - pagePad - dockPad - gaps) / 4;
  const diameter = Math.max(68, Math.min(88, Math.floor(cell - 2)));
  const size: RingSize = diameter >= 86 ? 'md' : diameter >= 78 ? 'hm' : diameter >= 72 ? 'sm' : 'xs';
  return { size, diameter };
}

function pickSize(width: number): RingSize {
  if (typeof width !== 'number' || width <= 0) return 'md';
  if (width >= 900) return 'md';
  if (width >= 768) return 'hm';
  return 'sm';
}
