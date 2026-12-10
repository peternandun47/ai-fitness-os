import { useCallback, type KeyboardEvent } from 'react';
import { useComposerVoice } from '../../hooks/useComposerVoice';
import { VoiceComposerStatus } from '../ui/VoiceComposerStatus';
import { VoiceInputButton } from '../ui/VoiceInputButton';

export function LogComposer({
  text,
  onChange,
  onSubmit,
  logging,
  logResult,
  examples,
  onExample,
}: {
  text: string;
  onChange: (v: string) => void;
  onSubmit: (spoken?: string) => void;
  logging: boolean;
  logResult: string | null;
  examples: string[];
  onExample: (ex: string) => void;
}) {
  const {
    supported,
    listening,
    transcribing,
    statusMessage,
    handleVoiceToggle,
    handleTypedChange,
    stopIfListening,
  } = useComposerVoice({
    value: text,
    onChange,
    onSubmit: (spoken) => onSubmit(spoken),
  });

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing && !transcribing) {
        e.preventDefault();
        stopIfListening();
        onSubmit(text);
      }
    },
    [onSubmit, stopIfListening, text, transcribing]
  );

  const activePlaceholder = listening
    ? 'Recording…'
    : transcribing
      ? 'Transcribing…'
      : (examples[0] ?? 'Bench 3×8 @ 80kg, RPE 8…');

  return (
    <div className="trn-composer">
      <div
        className={`trn-composer-box${listening ? ' is-listening' : ''}${transcribing ? ' is-transcribing' : ''}`}
      >
        <textarea
          className={`trn-composer-input${listening || transcribing ? ' is-dictating' : ''}`}
          placeholder={activePlaceholder}
          value={text}
          onChange={(e) => handleTypedChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          disabled={logging || transcribing}
          aria-label="Workout description"
        />
        <VoiceInputButton
          className="trn-voice-btn"
          listening={listening}
          transcribing={transcribing}
          supported={supported}
          disabled={logging}
          onClick={handleVoiceToggle}
        />
        <button
          type="button"
          className="trn-composer-send"
          onClick={() => {
            stopIfListening();
            onSubmit(text);
          }}
          disabled={logging || transcribing || !text.trim()}
          aria-label="Log session"
        >
          {logging ? '…' : '↑'}
        </button>
      </div>
      <VoiceComposerStatus
        listening={listening}
        transcribing={transcribing}
        message={statusMessage}
        onStopListening={handleVoiceToggle}
        hintClassName="trn-composer-kbd"
        statusClassName="trn-composer-status"
        hint={<>Ctrl+Enter to log{supported ? ' · Mic to dictate' : ''}</>}
      />
      {logResult && (
        <p role="status" className={`trn-log-result${logResult.startsWith('Error') ? ' trn-log-result-error' : ''}`}>
          {logResult}
        </p>
      )}
      {examples.length > 0 && (
        <div className="trn-composer-chips">
          <span className="trn-composer-chips-label">Recent</span>
          <div className="trn-chip-row">
            {examples.slice(0, 3).map((ex) => (
              <button key={ex} type="button" className="trn-example-chip" onClick={() => onExample(ex)} disabled={logging || transcribing}>
                {ex.length > 48 ? `${ex.slice(0, 48)}…` : ex}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
