import { useEffect, useRef, useState } from 'react';

function chunkSize(total: number): number {
  if (total > 600) return 4;
  if (total > 300) return 3;
  if (total > 120) return 2;
  return 1;
}

function delayAfter(prev: string, next: string, total: number): number {
  if (prev === '\n' && next === '\n') return 180;
  if ('.!?'.includes(prev)) return 140;
  if (prev === '\n') return 90;
  if (prev === ',') return 70;
  if (prev === ':' || prev === ';') return 55;
  if (next === ' ') return 6;
  if (total > 500) return 10;
  if (total > 200) return 14;
  return 18;
}

export function useTypewriter(
  text: string,
  active: boolean,
  onComplete?: () => void,
  onTick?: () => void
): { visible: string; isTyping: boolean } {
  const [index, setIndex] = useState(() => (active ? 0 : text.length));
  const completedRef = useRef(false);

  useEffect(() => {
    completedRef.current = false;
    setIndex(active ? 0 : text.length);
  }, [text, active]);

  useEffect(() => {
    if (!active) return;
    if (index >= text.length) {
      if (text.length > 0 && !completedRef.current) {
        completedRef.current = true;
        onComplete?.();
      }
      return;
    }

    const step = chunkSize(text.length);
    const prev = index > 0 ? text[index - 1] : '';
    const next = text[Math.min(index, text.length - 1)] ?? '';
    const ms = delayAfter(prev, next, text.length);

    const id = window.setTimeout(() => {
      setIndex((i) => {
        const nextIndex = Math.min(i + step, text.length);
        if (nextIndex > i) onTick?.();
        return nextIndex;
      });
    }, ms);

    return () => window.clearTimeout(id);
  }, [active, index, text, onComplete, onTick]);

  return {
    visible: active ? text.slice(0, index) : text,
    isTyping: active && index < text.length,
  };
}
