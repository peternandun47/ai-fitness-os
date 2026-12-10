import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export function useFocusOnHash(id: string, ready: boolean) {
  const location = useLocation();
  useEffect(() => {
    if (!ready || location.hash !== '#' + id) return;
    const target = document.getElementById(id);
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }, [id, ready, location.hash, location.key]);
}
