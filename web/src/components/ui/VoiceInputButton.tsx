import { IconMic, IconMicStop } from '../Icons';

export function VoiceInputButton({
  listening,
  transcribing,
  supported,
  disabled,
  onClick,
  className = '',
}: {
  listening: boolean;
  transcribing?: boolean;
  supported: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  if (!supported) return null;

  const active = listening || transcribing;

  return (
    <button
      type="button"
      className={`voice-input-btn${listening ? ' is-listening' : ''}${transcribing ? ' is-transcribing' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={(Boolean(disabled) || transcribing) && !listening}
      aria-label={
        transcribing ? 'Transcribing speech' : listening ? 'Stop and send dictation' : 'Start dictation'
      }
      aria-pressed={active}
      aria-busy={transcribing}
      title={transcribing ? 'Transcribing…' : listening ? 'Stop and send' : 'Dictate'}
    >
      {transcribing ? (
        <span className="voice-input-spinner" aria-hidden />
      ) : listening ? (
        <IconMicStop />
      ) : (
        <IconMic />
      )}
      {listening ? <span className="voice-input-pulse" aria-hidden /> : null}
    </button>
  );
}
