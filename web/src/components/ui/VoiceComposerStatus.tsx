import type { ReactNode } from 'react';

export function VoiceComposerStatus({
  listening,
  transcribing,
  message,
  hint,
  hintClassName,
  statusClassName = 'voice-composer-status',
  onStopListening,
}: {
  listening: boolean;
  transcribing?: boolean;
  message: string | null;
  hint?: ReactNode;
  hintClassName: string;
  statusClassName?: string;
  onStopListening?: () => void;
}) {
  if (transcribing) {
    return (
      <p className={`${statusClassName} is-transcribing`} role="status">
        <span className="voice-status-spinner" aria-hidden />
        Transcribing…
      </p>
    );
  }

  if (listening) {
    return (
      <button
        type="button"
        className={`${statusClassName} is-listening is-tappable`}
        onClick={onStopListening}
        aria-label="Stop recording and send"
      >
        <span className="voice-status-wave" aria-hidden>
          <span className="voice-status-bar" />
          <span className="voice-status-bar" />
          <span className="voice-status-bar" />
          <span className="voice-status-bar" />
        </span>
        Recording — tap to send
      </button>
    );
  }

  if (message) {
    return (
      <p className={`${statusClassName} is-error`} role="alert">
        {message}
      </p>
    );
  }

  if (!hint) return null;
  return <p className={hintClassName}>{hint}</p>;
}
