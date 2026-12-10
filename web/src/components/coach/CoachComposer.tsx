import { useCallback, useState, type KeyboardEvent } from 'react';
import { useAutosizeTextarea } from '../../hooks/useAutosizeTextarea';
import { useComposerVoice } from '../../hooks/useComposerVoice';
import { VoiceComposerStatus } from '../ui/VoiceComposerStatus';
import { VoiceInputButton } from '../ui/VoiceInputButton';

export function CoachComposer({
  value,
  onChange,
  onSend,
  disabled,
  busy,
  placeholder = 'Ask anything…',
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string) => void;
  disabled?: boolean;
  busy?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [textarea, setTextarea] = useState<HTMLTextAreaElement | null>(null);

  useAutosizeTextarea(textarea, value);

  const {
    supported,
    listening,
    transcribing,
    statusMessage,
    handleVoiceToggle,
    handleTypedChange,
    stopIfListening,
  } = useComposerVoice({ value, onChange, onSubmit: onSend });

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        if (disabled || busy || transcribing) return;
        stopIfListening();
        onSend(value);
      }
    },
    [busy, disabled, onSend, stopIfListening, transcribing, value]
  );

  const textareaDisabled = Boolean(disabled) || busy || transcribing;
  const voiceDisabled = Boolean(disabled) || busy || transcribing;
  const canSend = !textareaDisabled && value.trim().length > 0;
  const activePlaceholder = listening ? 'Recording…' : transcribing ? 'Transcribing…' : placeholder;

  return (
    <div className="coach-composer-shell">
      <div
        className={`coach-composer${textareaDisabled && !listening ? ' is-disabled' : ''}${listening ? ' is-listening' : ''}${transcribing ? ' is-transcribing' : ''}`}
      >
        <textarea
          ref={setTextarea}
          className={`coach-input${listening || transcribing ? ' is-dictating' : ''}`}
          placeholder={activePlaceholder}
          value={value}
          onChange={(e) => handleTypedChange(e.target.value)}
          onKeyDown={handleKeyDown}
          readOnly={textareaDisabled}
          rows={1}
          autoFocus={autoFocus}
          aria-label="Message"
        />
        <VoiceInputButton
          className="coach-voice-btn"
          listening={listening}
          transcribing={transcribing}
          supported={supported}
          disabled={voiceDisabled}
          onClick={handleVoiceToggle}
        />
        <button
          type="button"
          className="coach-send"
          onClick={() => {
            stopIfListening();
            onSend(value);
          }}
          disabled={!canSend}
          aria-label="Send message"
        >
          {busy ? (
            <span className="coach-send-busy" aria-hidden />
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M12 19V5m0 0l-6 6m6-6l6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>
      </div>
      <VoiceComposerStatus
        listening={listening}
        transcribing={transcribing}
        message={statusMessage}
        onStopListening={handleVoiceToggle}
        hintClassName="coach-composer-hint"
        statusClassName="coach-composer-status"
        hint={
          <>
            Enter to send · Shift+Enter for new line
            {supported ? ' · Mic to dictate' : ''}
          </>
        }
      />
    </div>
  );
}
