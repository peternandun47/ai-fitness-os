import { useLayoutEffect } from 'react';

const DEFAULT_MIN = 24;
const DEFAULT_MAX = 200;

export function useAutosizeTextarea(
  element: HTMLTextAreaElement | null,
  value: string,
  maxHeight = DEFAULT_MAX
) {
  useLayoutEffect(() => {
    if (!element) return;

    element.style.height = 'auto';
    const next = Math.max(DEFAULT_MIN, Math.min(element.scrollHeight, maxHeight));
    element.style.height = `${next}px`;
    element.style.overflowY = element.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [element, value, maxHeight]);
}
