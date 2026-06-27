import { useCallback, useEffect, useState } from 'react';
import { api, ensureAuth, signOut, type AuthMe } from './api';

export function useAuthSession() {
  const [auth, setAuth] = useState<AuthMe | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      await ensureAuth();
      setAuth(await api.getAuthMe());
    } catch {
      setAuth(null);
    }
  }, []);

  useEffect(() => {
    void refresh().finally(() => setReady(true));
  }, [refresh]);

  const logout = useCallback(async () => {
    await signOut();
    setAuth(null);
  }, []);

  const signedIn = Boolean(auth?.emailVerified);

  return { auth, ready, signedIn, refresh, logout };
}
