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
  onSubmit: () => void;
  logging: boolean;
  logResult: string | null;
  examples: string[];
  onExample: (ex: string) => void;
}) {
  return (
    <div className="trn-composer">
      <p className="trn-composer-hint">
        Sets, reps, load, RPE. Parsed into volume and fatigue.
      </p>
      <div className="trn-composer-box">
        <textarea
          className="trn-composer-input"
          placeholder={examples[0] ?? 'Bench 3×8 @ 80kg, RPE 8…'}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onSubmit();
            }
          }}
          rows={3}
          disabled={logging}
        />
        <button
          type="button"
          className="trn-composer-send"
          onClick={onSubmit}
          disabled={logging || !text.trim()}
          aria-label="Log session"
        >
          {logging ? '…' : '↑'}
        </button>
      </div>
      {logResult && (
        <p className={`trn-log-result${logResult.startsWith('Error') ? ' trn-log-result-error' : ''}`}>
          {logResult}
        </p>
      )}
      {examples.length > 0 && (
        <div className="trn-composer-chips">
          <span className="trn-composer-chips-label">Recent</span>
          <div className="trn-chip-row">
            {examples.slice(0, 3).map((ex) => (
              <button key={ex} type="button" className="trn-example-chip" onClick={() => onExample(ex)}>
                {ex.length > 48 ? `${ex.slice(0, 48)}…` : ex}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
