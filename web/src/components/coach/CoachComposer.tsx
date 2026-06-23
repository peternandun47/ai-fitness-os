import { useCallback, useState, type KeyboardEvent } from 'react';
import { useAutosizeTextarea } from '../../hooks/useAutosizeTextarea';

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

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onSend(value);
      }
    },
    [onSend, value]
  );

  const canSend = !disabled && !busy && value.trim().length > 0;

  return (
    <div className="coach-composer-shell">
      <div className={`coach-composer${disabled ? ' is-disabled' : ''}`}>
        <textarea
          ref={setTextarea}
          className="coach-input"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          rows={1}
          autoFocus={autoFocus}
          aria-label="Message"
        />
        <button
          type="button"
          className="coach-send"
          onClick={() => onSend(value)}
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
      <p className="coach-composer-hint">Enter to send · Shift+Enter for new line</p>
    </div>
  );
}
