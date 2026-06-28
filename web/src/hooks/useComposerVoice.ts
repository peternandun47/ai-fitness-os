import { useCallback, useEffect, useState } from 'react';
import { useWhisperVoice } from './useWhisperVoice';

export function useComposerVoice({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);

  const { supported, listening, transcribing, error, toggle, abort, clearError } = useWhisperVoice({
    onFinal: (text) => {
      if (text.trim()) {
        onChange(text);
        setNotice(null);
        try {
          navigator.vibrate?.(12);
        } catch {
          /* unsupported */
        }
        onSubmit(text.trim());
      } else {
        setNotice("Didn't catch that — try again.");
      }
    },
  });

  const statusMessage = notice ?? error;
  const busy = listening || transcribing;

  useEffect(() => {
    if (!statusMessage) return;
    const id = window.setTimeout(() => {
      setNotice(null);
      clearError();
    }, 4500);
    return () => window.clearTimeout(id);
  }, [statusMessage, clearError]);

  const handleVoiceToggle = useCallback(() => {
    if (transcribing) return;
    setNotice(null);
    clearError();
    toggle(value);
  }, [clearError, toggle, transcribing, value]);

  const handleTypedChange = useCallback(
    (next: string) => {
      if (listening) abort();
      setNotice(null);
      clearError();
      onChange(next);
    },
    [abort, clearError, listening, onChange]
  );

  const stopIfListening = useCallback(() => {
    if (listening) abort();
  }, [abort, listening]);

  return {
    supported,
    listening,
    transcribing,
    busy,
    statusMessage,
    handleVoiceToggle,
    handleTypedChange,
    stopIfListening,
  };
}
