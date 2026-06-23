import { useEffect, useState } from 'react';

export type RingSize = 'sm' | 'hm' | 'md';

export function useRingSize(): RingSize {
  const [size, setSize] = useState<RingSize>(() => {
    if (typeof window === 'undefined') return 'md';
    if (window.innerWidth >= 900) return 'md';
    if (window.innerWidth >= 768) return 'hm';
    return 'sm';
  });

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 900) setSize('md');
      else if (window.innerWidth >= 768) setSize('hm');
      else setSize('sm');
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}
