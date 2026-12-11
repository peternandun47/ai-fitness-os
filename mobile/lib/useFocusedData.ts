import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useFocusedData<T>(request: () => Promise<T>, fallback: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const revision = useRef(0);

  const reload = useCallback(async () => {
    const current = ++revision.current;
    setLoading(true);
    setError('');
    try {
      const result = await request();
      if (current === revision.current) setData(result);
    } catch (error) {
      if (current === revision.current) setError(getErrorMessage(error, fallback));
    } finally {
      if (current === revision.current) setLoading(false);
    }
  }, [fallback, request]);

  useFocusEffect(useCallback(() => {
    void reload();
    return () => { revision.current++; };
  }, [reload]));

  return { data, error, loading, reload };
}
