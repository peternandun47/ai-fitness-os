import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export function PwaShell() {
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    updateSwRef.current = registerSW({
      onNeedRefresh() {
        setUpdateReady(true);
      },
      onOfflineReady() {
        setOfflineReady(true);
      },
    });
  }, []);

  const dismissOffline = () => setOfflineReady(false);

  const applyUpdate = () => {
    void updateSwRef.current?.(true);
    setUpdateReady(false);
  };

  if (!updateReady && !offlineReady) return null;

  return (
    <div className="pwa-toast-stack" role="region" aria-label="App updates">
      {updateReady ? (
        <div className="pwa-toast pwa-toast-update" role="status">
          <p className="pwa-toast-text">A new version of Apex is ready.</p>
          <div className="pwa-toast-actions">
            <button type="button" className="pwa-toast-btn pwa-toast-btn-primary" onClick={applyUpdate}>
              Refresh
            </button>
            <button type="button" className="pwa-toast-btn" onClick={() => setUpdateReady(false)}>
              Later
            </button>
          </div>
        </div>
      ) : null}
      {offlineReady ? (
        <div className="pwa-toast pwa-toast-offline" role="status">
          <p className="pwa-toast-text">Apex is ready for offline use. Data still needs a connection.</p>
          <button type="button" className="pwa-toast-btn" onClick={dismissOffline}>
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
